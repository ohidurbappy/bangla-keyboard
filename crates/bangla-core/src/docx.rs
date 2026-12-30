//! Word files (.docx) written in Bijoy fonts, to Unicode.
//!
//! A .docx is a zip of XML files. Unzipping is left to the caller: this takes
//! the text of one file at a time and gives it back with the Bijoy text
//! converted. Nothing else changes, not even the spacing of the XML, because
//! the file is cut into tags and text here and never built anew.
//!
//! Bijoy text is ordinary characters, so only its font tells it from English.
//! The font of a run is worked out as Word does: the defaults of the document,
//! the style of the paragraph, the character style, then the run itself.
//!
//! Word draws Unicode Bangla with the font, size, bold and italic that it
//! keeps for complex scripts (`cs`, `szCs`, `bCs`, `iCs`), which a Bijoy document
//! never set. A converted run gets them from what it looked like, or it would
//! change size. The styles stay as they are: what is not converted must look
//! as before.
//!
//! Not converted is what Word writes itself: page numbers and dates, which
//! are fields, and the numbers of lists. In a Bijoy font their digits show as
//! Bangla ones, and in a Unicode font they would turn English.

use crate::bijoy;
use std::collections::HashMap;
use std::ops::Range;
use std::rc::Rc;

/// The namespace of Word's own elements, as it is and as "Strict" files have it.
const MAIN: [&str; 2] = [
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
];

/// The children of `w:rPr` in the order that Word wants them.
const ORDER: [&str; 43] = [
    "ins",
    "del",
    "moveFrom",
    "moveTo",
    "rStyle",
    "rFonts",
    "b",
    "bCs",
    "i",
    "iCs",
    "caps",
    "smallCaps",
    "strike",
    "dstrike",
    "outline",
    "shadow",
    "emboss",
    "imprint",
    "noProof",
    "snapToGrid",
    "vanish",
    "webHidden",
    "color",
    "spacing",
    "w",
    "kern",
    "position",
    "sz",
    "szCs",
    "highlight",
    "u",
    "effect",
    "bdr",
    "shd",
    "fitText",
    "vertAlign",
    "rtl",
    "cs",
    "em",
    "lang",
    "eastAsianLayout",
    "specVanish",
    "oMath",
];

/// Fields whose result is text of the document, or typed by its reader. Word
/// makes the result of every other field anew, and would write the digits of a
/// page number as English ones into a Unicode font.
const COPIED: [&str; 5] = ["TOC", "HYPERLINK", "REF", "STYLEREF", "FORMTEXT"];

/// Holds nothing that is shown, or what was deleted: not to be read.
const SKIPPED: [&str; 14] = [
    "del",
    "moveFrom",
    "delText",
    "delInstrText",
    "rPrChange",
    "pPrChange",
    "sdtPr",
    "sdtEndPr",
    "tblPr",
    "tblPrEx",
    "tblGrid",
    "trPr",
    "tcPr",
    "sectPr",
];

/// How far a cut between two runs may move to get out of a letter.
const MAX_SHIFT: usize = 12;
/// Longer "words" are no words. Around a cut, this much of them is looked at.
const NEAR: usize = 100;

/// All Bijoy fonts have names that end in MJ, but those that end in OMJ are
/// for Unicode.
pub fn is_bijoy_font(name: &str) -> bool {
    let name = name.trim().to_ascii_uppercase();
    name.ends_with("MJ") && !name.ends_with("OMJ")
}

// ---- XML, as far as it is needed ----

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    Open,
    Close,
    /// `<w:b/>`
    Empty,
    Text,
    /// Comments and the like
    Other,
}

#[derive(Clone, Copy, Debug)]
struct Token<'a> {
    kind: Kind,
    /// Of a tag, with its prefix.
    name: &'a str,
    start: usize,
    end: usize,
}

/// Cuts XML into tags and what is between them. Takes anything: what is no
/// XML comes out as text.
struct Lexer<'a> {
    xml: &'a str,
    at: usize,
}

impl<'a> Lexer<'a> {
    fn new(xml: &'a str) -> Lexer<'a> {
        Lexer { xml, at: 0 }
    }

    /// Pass over the rest of the element whose start tag was just read.
    fn skip_element(&mut self) {
        let mut depth = 1;
        while depth > 0 {
            match self.next().map(|t| t.kind) {
                Some(Kind::Open) => depth += 1,
                Some(Kind::Close) => depth -= 1,
                Some(_) => {}
                None => return,
            }
        }
    }
}

impl<'a> Iterator for Lexer<'a> {
    type Item = Token<'a>;

    fn next(&mut self) -> Option<Token<'a>> {
        let rest = &self.xml[self.at..];
        let start = self.at;
        let token = |kind, name, len: usize| Token { kind, name, start, end: start + len };
        if rest.is_empty() {
            return None;
        }
        let token = if !rest.starts_with('<') {
            token(Kind::Text, "", rest.find('<').unwrap_or(rest.len()))
        } else if let Some((open, close)) =
            [("<!--", "-->"), ("<![CDATA[", "]]>"), ("<?", "?>"), ("<!", ">")].iter().find(|x| rest.starts_with(x.0))
        {
            let len = rest[open.len()..].find(close).map_or(rest.len(), |i| open.len() + i + close.len());
            token(Kind::Other, "", len)
        } else {
            match tag_len(rest) {
                None => token(Kind::Other, "", rest.len()),
                Some(len) => {
                    let closing = rest.starts_with("</");
                    let inside = &rest[1 + closing as usize..len - 1];
                    let name = &inside[..inside.find(|c: char| c.is_whitespace() || c == '/').unwrap_or(inside.len())];
                    let kind = match (closing, inside.ends_with('/')) {
                        (true, _) => Kind::Close,
                        (false, true) => Kind::Empty,
                        (false, false) => Kind::Open,
                    };
                    token(kind, name, len)
                }
            }
        };
        self.at = token.end;
        Some(token)
    }
}

/// The length of the tag at the start of `xml`. A `>` may stand in a value.
fn tag_len(xml: &str) -> Option<usize> {
    let mut quote = None;
    for (i, b) in xml.bytes().enumerate() {
        match (quote, b) {
            (None, b'"' | b'\'') => quote = Some(b),
            (Some(q), _) if q == b => quote = None,
            (None, b'>') => return Some(i + 1),
            _ => {}
        }
    }
    None
}

/// The attributes of a start tag: names with their prefixes, values as written.
struct Attributes<'a>(&'a str);

impl<'a> Attributes<'a> {
    fn of(tag: &'a str) -> Attributes<'a> {
        let named = tag.trim_start_matches('<');
        Attributes(&named[named.find(|c: char| c.is_whitespace() || c == '/' || c == '>').unwrap_or(named.len())..])
    }
}

impl<'a> Iterator for Attributes<'a> {
    type Item = (&'a str, &'a str);

    fn next(&mut self) -> Option<(&'a str, &'a str)> {
        let rest = self.0.trim_start();
        let equals = rest.find(['=', '>'])?;
        let value = rest[equals..].strip_prefix('=')?.trim_start();
        let quote = value.chars().next().filter(|q| matches!(q, '"' | '\''))?;
        let len = value[1..].find(quote)?;
        self.0 = &value[len + 2..];
        Some((rest[..equals].trim_end(), &value[1..1 + len]))
    }
}

/// The value of an attribute, whatever its prefix.
fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    Attributes::of(tag).find(|(n, _)| n.rsplit(':').next() == Some(name)).map(|(_, value)| value)
}

/// Whether a property such as `w:b` is on: it is, unless it says otherwise.
fn is_on(tag: &str) -> bool {
    !matches!(attr(tag, "val"), Some("0" | "false" | "off"))
}

/// The prefix that Word's own elements have in this file, with its colon.
fn prefix(xml: &str) -> String {
    let root = Lexer::new(xml).find(|t| matches!(t.kind, Kind::Open | Kind::Empty));
    let mut declared = root.into_iter().flat_map(|t| Attributes::of(&xml[t.start..t.end]));
    let named = declared.find_map(|(name, uri)| name.strip_prefix("xmlns:").filter(|_| MAIN.contains(&uri)));
    format!("{}:", named.unwrap_or("w"))
}

/// The name of one of Word's own elements without the prefix; `""` for others.
fn local<'a>(name: &'a str, w: &str) -> &'a str {
    name.strip_prefix(w).unwrap_or("")
}

/// Text as it is meant. `None` if there is something in it that is not known.
fn unescape(text: &str) -> Option<String> {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let end = rest[at..].find(';')?;
        out.push(match &rest[at + 1..at + end] {
            "amp" => '&',
            "lt" => '<',
            "gt" => '>',
            "quot" => '"',
            "apos" => '\'',
            code => {
                let code = code.strip_prefix('#')?;
                let number = match code.strip_prefix('x') {
                    Some(hex) => u32::from_str_radix(hex, 16),
                    None => code.parse(),
                };
                char::from_u32(number.ok()?)?
            }
        });
        rest = &rest[at + end + 1..];
    }
    out.push_str(rest);
    Some(out)
}

/// Text as XML holds it, between tags or in a value.
fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out += "&amp;",
            '<' => out += "&lt;",
            '>' => out += "&gt;",
            '"' => out += "&quot;",
            // Read back as a line feed if it stands there as itself.
            '\r' => out += "&#13;",
            _ => out.push(c),
        }
    }
    out
}

// ---- what text looks like ----

/// The properties of text that matter here. `None` leaves it to the style
/// below.
#[derive(Clone, Debug, Default, PartialEq)]
struct Look {
    /// The font for English letters, which is the one for Bijoy text.
    ascii: Option<Rc<str>>,
    /// The font for the other characters of western languages, also Bijoy's.
    hansi: Option<Rc<str>>,
    /// In half points.
    size: Option<Rc<str>>,
    size_cs: Option<Rc<str>>,
    bold: Option<bool>,
    bold_cs: Option<bool>,
    italic: Option<bool>,
    italic_cs: Option<bool>,
}

impl Look {
    /// This, with what it leaves open taken from `base`.
    fn over(&self, base: &Look) -> Look {
        Look {
            ascii: self.ascii.clone().or_else(|| base.ascii.clone()),
            hansi: self.hansi.clone().or_else(|| base.hansi.clone()),
            size: self.size.clone().or_else(|| base.size.clone()),
            size_cs: self.size_cs.clone().or_else(|| base.size_cs.clone()),
            bold: self.bold.or(base.bold),
            bold_cs: self.bold_cs.or(base.bold_cs),
            italic: self.italic.or(base.italic),
            italic_cs: self.italic_cs.or(base.italic_cs),
        }
    }

    /// Take in a child of `w:rPr`.
    fn read(&mut self, name: &str, tag: &str, theme: &Theme) {
        let value = || attr(tag, "val").map(Rc::from);
        // A font of the theme counts for more than one named beside it.
        let font = |own: &str, themed: &str| match attr(tag, themed) {
            Some(part) => Some(theme.font(part)),
            None => attr(tag, own).map(|name| Rc::from(unescape(name).as_deref().unwrap_or(name))),
        };
        match name {
            "rFonts" => {
                self.ascii = font("ascii", "asciiTheme").or(self.ascii.take());
                self.hansi = font("hAnsi", "hAnsiTheme").or(self.hansi.take());
            }
            "sz" => self.size = value(),
            "szCs" => self.size_cs = value(),
            "b" => self.bold = Some(is_on(tag)),
            "bCs" => self.bold_cs = Some(is_on(tag)),
            "i" => self.italic = Some(is_on(tag)),
            "iCs" => self.italic_cs = Some(is_on(tag)),
            _ => {}
        }
    }

    fn bijoy_font(&self) -> Option<Rc<str>> {
        [&self.ascii, &self.hansi].into_iter().flatten().find(|font| is_bijoy_font(font)).cloned()
    }
}

/// The two fonts of the theme, for headings and for text.
struct Theme {
    major: Rc<str>,
    minor: Rc<str>,
}

impl Theme {
    fn read(xml: &str) -> Theme {
        let mut theme = Theme { major: Rc::from(""), minor: Rc::from("") };
        let mut place = None;
        for t in Lexer::new(xml) {
            // Whatever the prefix: it is a file of its own kind.
            match (t.name.rsplit(':').next().unwrap_or(""), t.kind) {
                ("majorFont", Kind::Open) => place = Some(&mut theme.major),
                ("minorFont", Kind::Open) => place = Some(&mut theme.minor),
                ("majorFont" | "minorFont", Kind::Close) => place = None,
                ("latin", Kind::Open | Kind::Empty) => {
                    if let (Some(font), Some(name)) = (place.take(), attr(&xml[t.start..t.end], "typeface")) {
                        *font = Rc::from(unescape(name).as_deref().unwrap_or(name));
                    }
                }
                _ => {}
            }
        }
        theme
    }

    /// The font for a value such as `minorHAnsi`.
    fn font(&self, part: &str) -> Rc<str> {
        if part.starts_with("major") { &self.major } else { &self.minor }.clone()
    }
}

/// A `w:rPr` as it stands in the file.
struct RunProps<'a> {
    /// Where all of it is.
    range: Range<usize>,
    /// Its children: name without prefix, `""` if it is not one of Word's own,
    /// and place.
    children: Vec<(&'a str, Range<usize>)>,
    /// The character style.
    style: Option<&'a str>,
    look: Look,
}

/// Read the `w:rPr` whose start tag is `open`.
fn read_props<'a>(lexer: &mut Lexer<'a>, open: Token<'a>, w: &str, theme: &Theme) -> RunProps<'a> {
    let xml = lexer.xml;
    let mut props = RunProps { range: open.start..open.end, children: Vec::new(), style: None, look: Look::default() };
    if open.kind == Kind::Empty {
        return props;
    }
    // Cut short, it ends where the file does.
    props.range.end = xml.len();
    let mut depth = 0;
    let mut child = ("", 0);
    for t in lexer.by_ref() {
        match t.kind {
            Kind::Open | Kind::Empty if depth == 0 => {
                let name = local(t.name, w);
                let tag = &xml[t.start..t.end];
                match name {
                    "rStyle" => props.style = attr(tag, "val"),
                    _ => props.look.read(name, tag, theme),
                }
                if t.kind == Kind::Empty {
                    props.children.push((name, t.start..t.end));
                } else {
                    child = (name, t.start);
                    depth = 1;
                }
            }
            Kind::Open => depth += 1,
            Kind::Close if depth == 0 => {
                props.range.end = t.end;
                break;
            }
            Kind::Close => {
                depth -= 1;
                if depth == 0 {
                    props.children.push((child.0, child.1..t.end));
                }
            }
            _ => {}
        }
    }
    props
}

/// Read the rest of a `w:numPr`: whether it gives the paragraph a number or
/// a bullet. It can also take away the one that the style gives.
fn read_numbering(lexer: &mut Lexer, w: &str) -> bool {
    let xml = lexer.xml;
    let mut numbered = true;
    let mut depth = 0;
    for t in lexer.by_ref() {
        match t.kind {
            Kind::Close if depth == 0 => break,
            Kind::Close => depth -= 1,
            Kind::Open => depth += 1,
            Kind::Empty if local(t.name, w) == "numId" => numbered = attr(&xml[t.start..t.end], "val") != Some("0"),
            _ => {}
        }
    }
    numbered
}

struct Style {
    look: Look,
    /// Its paragraphs have a number or a bullet before them.
    numbered: bool,
}

/// What `word/styles.xml` and the theme say about the look of text.
pub struct Styles {
    /// Of text that no style says anything about.
    defaults: Look,
    /// By id, with all that each is based on.
    styles: HashMap<String, Style>,
    /// The id of the style of paragraphs that name none.
    normal: Option<String>,
    theme: Theme,
}

impl Styles {
    /// `styles` is the text of `word/styles.xml` and `theme` that of
    /// `word/theme/theme1.xml`. Either may be empty if the file has none.
    pub fn read(styles: &str, theme: &str) -> Styles {
        let xml = styles;
        let theme = Theme::read(theme);
        let w = prefix(xml);
        let mut lexer = Lexer::new(xml);
        let mut defaults = Look::default();
        let mut normal = None;
        let mut own: HashMap<&str, (Option<&str>, Look, Option<bool>)> = HashMap::new();
        let mut in_defaults = false;
        while let Some(t) = lexer.next() {
            let tag = &xml[t.start..t.end];
            match (local(t.name, &w), t.kind) {
                ("rPrDefault", Kind::Open) => in_defaults = true,
                ("rPrDefault", Kind::Close) => in_defaults = false,
                ("rPr", Kind::Open | Kind::Empty) if in_defaults => {
                    defaults = read_props(&mut lexer, t, &w, &theme).look
                }
                ("style", Kind::Open) => {
                    let (mut based_on, mut look, mut numbered) = (None, Look::default(), None);
                    while let Some(child) = lexer.next() {
                        match (local(child.name, &w), child.kind) {
                            (_, Kind::Close) => break,
                            ("basedOn", Kind::Empty) => based_on = attr(&xml[child.start..child.end], "val"),
                            ("rPr", Kind::Open | Kind::Empty) => look = read_props(&mut lexer, child, &w, &theme).look,
                            ("pPr", Kind::Open) => {
                                while let Some(inner) = lexer.next() {
                                    match (local(inner.name, &w), inner.kind) {
                                        (_, Kind::Close) => break,
                                        ("numPr", Kind::Open) => numbered = Some(read_numbering(&mut lexer, &w)),
                                        (_, Kind::Open) => lexer.skip_element(),
                                        _ => {}
                                    }
                                }
                            }
                            // Also the looks of parts of a table, which are not this style's.
                            (_, Kind::Open) => lexer.skip_element(),
                            _ => {}
                        }
                    }
                    let Some(id) = attr(tag, "styleId") else { continue };
                    if attr(tag, "type") == Some("paragraph")
                        && matches!(attr(tag, "default"), Some("1" | "true" | "on"))
                    {
                        normal.get_or_insert(id.to_string());
                    }
                    own.insert(id, (based_on, look, numbered));
                }
                _ => {}
            }
        }
        let whole = |id: &&str| {
            let (mut base, mut look, mut numbered) = own[*id].clone();
            // Not for ever, if styles are based on each other in a circle.
            for _ in 0..20 {
                let Some((below, more, list)) = base.and_then(|id| own.get(id)) else { break };
                look = look.over(more);
                numbered = numbered.or(*list);
                base = *below;
            }
            (id.to_string(), Style { look, numbered: numbered == Some(true) })
        };
        Styles { defaults, styles: own.keys().map(whole).collect(), normal, theme }
    }

    /// The style of a paragraph that names this one, or none.
    fn of(&self, style: Option<&str>) -> Option<&Style> {
        style.and_then(|id| self.styles.get(id)).or_else(|| self.styles.get(self.normal.as_deref()?))
    }

    /// The look that a paragraph of this style gives its text.
    fn paragraph(&self, style: Option<&str>) -> Look {
        match self.of(style) {
            Some(style) => style.look.over(&self.defaults),
            None => self.defaults.clone(),
        }
    }

    fn numbered(&self, style: Option<&str>) -> bool {
        self.of(style).is_some_and(|style| style.numbered)
    }

    /// The look of a run, or of the mark that ends a paragraph, with these
    /// properties of its own.
    fn look(&self, paragraph: &Look, own: Option<&RunProps>) -> Look {
        let Some(own) = own else { return paragraph.clone() };
        match own.style.and_then(|id| self.styles.get(id)) {
            Some(style) => own.look.over(&style.look.over(paragraph)),
            None => own.look.over(paragraph),
        }
    }
}

// ---- converting ----

/// What was done to a part, to tell the user.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Summary {
    /// Paragraphs with text that was converted.
    pub paragraphs: usize,
    /// Fields with Bijoy text that was left as it is: see `COPIED`.
    pub fields: usize,
    /// The Bijoy fonts of the converted text, in order of appearance.
    pub fonts: Vec<String>,
    /// As in `bijoy::Converted`.
    pub unknown: Vec<char>,
}

/// The text of one `w:t` of a Bijoy run.
struct Piece {
    /// Index of its run in the paragraph.
    run: usize,
    /// The start tag.
    open: Range<usize>,
    content: Range<usize>,
    text: String,
}

struct Run<'a> {
    /// Where its properties would go if it has none.
    at: usize,
    props: Option<RunProps<'a>>,
    /// Worked out when it turns out to have text: its look, and its Bijoy
    /// font if it has one.
    look: Option<(Look, Option<Rc<str>>)>,
    /// How many `Piece`s are of it.
    pieces: usize,
    /// Whether some of its text is Unicode Bangla already.
    unicode: bool,
    changed: bool,
}

struct Paragraph<'a> {
    open: Token<'a>,
    style: Option<&'a str>,
    /// What the style says, once it was asked for.
    base: Option<Look>,
    /// `w:pPr`, and whether that is an empty tag.
    props: Option<(Range<usize>, bool)>,
    /// The properties of the mark that ends the paragraph, in `w:pPr`.
    mark: Option<RunProps<'a>>,
    /// Where they would go if there are none.
    mark_at: usize,
    /// What the paragraph itself says about having a number before it.
    numbered: Option<bool>,
    runs: Vec<Run<'a>>,
    /// Whether the last of `runs` is still being read.
    in_run: bool,
    /// Bijoy text with nothing in between that shows.
    stretch: Vec<Piece>,
    changed: bool,
}

#[derive(Default)]
struct Field {
    /// What kind it is, and what it is to do.
    code: String,
    /// The code is over and its result is being read.
    result: bool,
    copied: bool,
    /// Counted as one that was left alone.
    kept: bool,
}

fn is_copied(code: &str) -> bool {
    code.split_whitespace().next().is_some_and(|kind| COPIED.iter().any(|c| c.eq_ignore_ascii_case(kind)))
}

struct Converter<'a> {
    xml: &'a str,
    lexer: Lexer<'a>,
    w: String,
    styles: &'a Styles,
    font: String,
    /// Those being read: one, and more in a text box.
    paragraphs: Vec<Paragraph<'a>>,
    /// Fields go on over paragraphs, and are in each other.
    fields: Vec<Field>,
    /// What to put in place of which stretch of the file.
    edits: Vec<(Range<usize>, String)>,
    summary: Summary,
}

/// One part of a Word file (the document, a header, the footnotes…) with its
/// Bijoy text in Unicode and in the font called `font`. Text that is given
/// back the same had nothing to convert.
pub fn to_unicode(part: &str, styles: &Styles, font: &str) -> (String, Summary) {
    let mut converter = Converter {
        xml: part,
        lexer: Lexer::new(part),
        w: prefix(part),
        styles,
        font: escape(font),
        paragraphs: Vec::new(),
        fields: Vec::new(),
        edits: Vec::new(),
        summary: Summary::default(),
    };
    converter.read();
    let Converter { mut edits, summary, .. } = converter;
    // What is put in comes before what is replaced at the same place.
    edits.sort_by_key(|(range, _)| (range.start, range.end));
    let mut out = String::with_capacity(part.len() + part.len() / 2);
    let mut at = 0;
    for (range, text) in edits {
        // Not so in any file that Word can open.
        if range.start < at {
            continue;
        }
        out += &part[at..range.start];
        out += &text;
        at = range.end;
    }
    out += &part[at..];
    (out, summary)
}

impl<'a> Converter<'a> {
    fn read(&mut self) {
        while let Some(t) = self.lexer.next() {
            if matches!(t.kind, Kind::Text | Kind::Other) {
                continue;
            }
            let tag = &self.xml[t.start..t.end];
            let in_run = self.paragraphs.last().is_some_and(|p| p.in_run);
            match (local(t.name, &self.w), t.kind) {
                ("p", Kind::Open) => self.paragraphs.push(Paragraph::new(t)),
                ("p", Kind::Empty) => {
                    self.paragraphs.push(Paragraph::new(t));
                    self.end_paragraph();
                }
                ("p", Kind::Close) => self.end_paragraph(),
                ("pPr", Kind::Open | Kind::Empty) if !in_run => self.read_paragraph_props(t),
                ("r", Kind::Open) if !in_run => {
                    if let Some(p) = self.paragraphs.last_mut() {
                        let run = Run { at: t.end, props: None, look: None, pieces: 0, unicode: false, changed: false };
                        p.runs.push(run);
                        p.in_run = true;
                    }
                }
                ("r", Kind::Close) => {
                    if let Some(p) = self.paragraphs.last_mut() {
                        p.in_run = false;
                    }
                }
                ("rPr", Kind::Open | Kind::Empty) if in_run => {
                    let props = read_props(&mut self.lexer, t, &self.w, &self.styles.theme);
                    if let Some(run) = self.paragraphs.last_mut().and_then(|p| p.runs.last_mut()) {
                        run.props.get_or_insert(props);
                    }
                }
                ("t", Kind::Open) if in_run => self.read_text(t),
                // Nothing that shows.
                ("t" | "r" | "lastRenderedPageBreak", _) => {}
                ("fldChar", Kind::Open | Kind::Empty) => {
                    self.cut();
                    match attr(tag, "fldCharType") {
                        Some("begin") => self.fields.push(Field::default()),
                        Some("separate") => {
                            if let Some(field) = self.fields.last_mut() {
                                field.result = true;
                                field.copied = is_copied(&field.code);
                            }
                        }
                        Some("end") => drop(self.fields.pop()),
                        _ => {}
                    }
                    if t.kind == Kind::Open {
                        self.lexer.skip_element();
                    }
                }
                ("instrText", Kind::Open) => {
                    let end = self.lexer.by_ref().find(|c| c.kind == Kind::Close).map_or(self.xml.len(), |c| c.start);
                    let code = &self.xml[t.end..end];
                    if let Some(field) = self.fields.last_mut().filter(|f| !f.result) {
                        field.code += unescape(code).as_deref().unwrap_or(code);
                    }
                }
                ("fldSimple", Kind::Open) => {
                    self.cut();
                    let code = attr(tag, "instr").and_then(unescape).unwrap_or_default();
                    self.fields.push(Field { result: true, copied: is_copied(&code), code, kept: false });
                }
                ("fldSimple", Kind::Close) => {
                    self.cut();
                    self.fields.pop();
                }
                (name, Kind::Open) if SKIPPED.contains(&name) => self.lexer.skip_element(),
                (_, Kind::Open | Kind::Empty) if t.name.ends_with(":oMath") || t.name.ends_with(":oMathPara") => {
                    self.cut();
                    if t.kind == Kind::Open {
                        self.lexer.skip_element();
                    }
                }
                // A tab, a line break, a picture, a footnote: the text before it ends there.
                (_, Kind::Open | Kind::Empty) if in_run => self.cut(),
                _ => {}
            }
        }
        // Cut short: what was begun is still dealt with.
        while !self.paragraphs.is_empty() {
            self.end_paragraph();
        }
    }

    /// Read the `w:pPr` whose start tag is `open`.
    fn read_paragraph_props(&mut self, open: Token<'a>) {
        if !self.paragraphs.last().is_some_and(|p| p.props.is_none()) {
            if open.kind == Kind::Open {
                self.lexer.skip_element();
            }
            return;
        }
        let (mut style, mut mark, mut mark_at, mut end) = (None, None, None, open.end);
        let mut numbered = None;
        if open.kind == Kind::Open {
            while let Some(t) = self.lexer.next() {
                match (local(t.name, &self.w), t.kind) {
                    (_, Kind::Close) => {
                        mark_at.get_or_insert(t.start);
                        end = t.end;
                        break;
                    }
                    ("pStyle", Kind::Empty) => style = attr(&self.xml[t.start..t.end], "val"),
                    ("rPr", Kind::Open | Kind::Empty) => {
                        mark = Some(read_props(&mut self.lexer, t, &self.w, &self.styles.theme));
                    }
                    // The only two that come after the properties of the mark.
                    ("sectPr" | "pPrChange", Kind::Open | Kind::Empty) => {
                        mark_at.get_or_insert(t.start);
                        if t.kind == Kind::Open {
                            self.lexer.skip_element();
                        }
                    }
                    ("numPr", Kind::Open) => numbered = Some(read_numbering(&mut self.lexer, &self.w)),
                    (_, Kind::Open) => self.lexer.skip_element(),
                    _ => {}
                }
            }
        }
        if let Some(p) = self.paragraphs.last_mut() {
            p.numbered = numbered;
            p.style = style;
            p.mark = mark;
            p.mark_at = mark_at.unwrap_or(end);
            p.props = Some((open.start..end, open.kind == Kind::Empty));
        }
    }

    /// Read the `w:t` whose start tag is `open`.
    fn read_text(&mut self, open: Token<'a>) {
        let mut plain = true;
        let mut end = None;
        for t in self.lexer.by_ref() {
            match t.kind {
                Kind::Close if t.name == open.name => {
                    end = Some(t.start);
                    break;
                }
                Kind::Text => {}
                _ => plain = false,
            }
        }
        let Some(end) = end else { return };
        let mut text = unescape(&self.xml[open.end..end]).filter(|_| plain);
        // Word drops the spaces at the ends unless told to keep them.
        if attr(&self.xml[open.start..open.end], "space") != Some("preserve") {
            text = text.map(|t| t.trim().to_string());
        }
        let styles = self.styles;
        let Some(p) = self.paragraphs.last_mut() else { return };
        let index = p.runs.len() - 1;
        let run = &mut p.runs[index];
        if run.look.is_none() {
            let base = p.base.get_or_insert_with(|| styles.paragraph(p.style));
            let look = styles.look(base, run.props.as_ref());
            let font = look.bijoy_font();
            run.look = Some((look, font));
        }
        let bijoy = run.look.as_ref().is_some_and(|(_, font)| font.is_some());
        match text {
            Some(text) if bijoy && self.fields.iter().all(|f| f.result && f.copied) => {
                run.pieces += 1;
                run.unicode |= bijoy::has_bangla(&text);
                p.stretch.push(Piece { run: index, open: open.start..open.end, content: open.end..end, text });
            }
            text => {
                let kept = bijoy && text.as_ref().is_some_and(|t| bijoy::to_unicode(t).text != *t);
                // The outermost field that keeps it stands for all inside it.
                if let Some(field) =
                    self.fields.iter_mut().find(|f| !(f.result && f.copied)).filter(|f| kept && !f.kept)
                {
                    field.kept = true;
                    self.summary.fields += 1;
                }
                if text.is_none_or(|t| !t.is_empty()) {
                    self.cut();
                }
            }
        }
    }

    /// Something that is no Bijoy text follows in the paragraph: convert what
    /// came before it.
    fn cut(&mut self) {
        let Some(p) = self.paragraphs.last_mut() else { return };
        if p.stretch.is_empty() {
            return;
        }
        let stretch = std::mem::take(&mut p.stretch);
        let texts: Vec<&str> = stretch.iter().map(|piece| piece.text.as_str()).collect();
        let (converted, unknown) = convert_pieces(&texts);
        for (piece, new) in stretch.iter().zip(converted) {
            if new == piece.text {
                continue;
            }
            p.runs[piece.run].changed = true;
            p.changed = true;
            let mut open = self.xml[piece.open.clone()].to_string();
            if new.trim() != new && attr(&open, "space").is_none() {
                open.insert_str(open.len() - 1, " xml:space=\"preserve\"");
            }
            self.edits.push((piece.open.start..piece.content.end, open + &escape(&new)));
        }
        for c in unknown {
            if self.summary.unknown.len() < bijoy::MOST_UNKNOWN && !self.summary.unknown.contains(&c) {
                self.summary.unknown.push(c);
            }
        }
    }

    fn end_paragraph(&mut self) {
        self.cut();
        let Some(mut p) = self.paragraphs.pop() else { return };
        self.summary.paragraphs += p.changed as usize;
        for run in &p.runs {
            // Text that was Unicode before keeps the look it had.
            let Some((look, Some(font))) =
                run.look.as_ref().filter(|_| run.pieces > 0 && (run.changed || !run.unicode))
            else {
                continue;
            };
            if run.changed && self.summary.fonts.len() < 20 && !self.summary.fonts.iter().any(|f| **f == **font) {
                self.summary.fonts.push(font.to_string());
            }
            let new = self.restyle(run.props.as_ref(), look);
            self.edits.push((run.props.as_ref().map_or(run.at..run.at, |props| props.range.clone()), new));
        }

        // The mark at its end, which the next paragraph takes after when
        // somebody goes on writing.
        let base = p.base.take().unwrap_or_else(|| self.styles.paragraph(p.style));
        let look = self.styles.look(&base, p.mark.as_ref());
        // But the number before a paragraph is drawn as its mark is, and only
        // a Bijoy font draws the digits that Word puts there as Bangla ones.
        let numbered = p.numbered.unwrap_or_else(|| self.styles.numbered(p.style));
        if look.bijoy_font().is_none() || numbered {
            return;
        }
        let new = self.restyle(p.mark.as_ref(), &look);
        let w = &self.w;
        let whole = format!("<{w}pPr>{new}</{w}pPr>");
        let edit = match (&p.mark, &p.props) {
            (Some(mark), _) => (mark.range.clone(), new),
            (None, Some((_, false))) => (p.mark_at..p.mark_at, new),
            (None, Some((props, true))) => (props.clone(), whole),
            (None, None) if p.open.kind == Kind::Open => (p.open.end..p.open.end, whole),
            // An empty paragraph written as one tag.
            (None, None) => {
                let tag = self.xml[p.open.start..p.open.end].trim_end_matches('>').trim_end_matches('/');
                (p.open.start..p.open.end, format!("{tag}>{whole}</{}>", p.open.name))
            }
        };
        self.edits.push(edit);
    }

    /// `w:rPr` for text that looked like `look` in a Bijoy font and is Unicode
    /// now. `own` is the one it had.
    fn restyle(&self, own: Option<&RunProps>, look: &Look) -> String {
        let (w, font) = (&self.w, &self.font);
        let rank = |name: &str| match ORDER.iter().position(|o| *o == name) {
            Some(place) => place,
            None => ORDER.len() + (name == "rPrChange") as usize,
        };
        let mut children: Vec<(&str, String)> = Vec::new();
        for (name, range) in own.iter().flat_map(|own| &own.children) {
            children.push((*name, self.xml[range.clone()].to_string()));
        }
        let mut set = |name: &'static str, xml: String| match children.iter().position(|c| c.0 == name) {
            Some(at) => children[at].1 = xml,
            None => {
                let at = children.iter().position(|c| rank(c.0) > rank(name)).unwrap_or(children.len());
                children.insert(at, (name, xml));
            }
        };

        // The font, for all it could be asked of: Word asks `cs`.
        let mut fonts = format!("<{w}rFonts {w}ascii=\"{font}\" {w}hAnsi=\"{font}\" {w}cs=\"{font}\"");
        let had = own.and_then(|own| own.children.iter().find(|c| c.0 == "rFonts"));
        for (name, value) in had.into_iter().flat_map(|(_, range)| Attributes::of(&self.xml[range.clone()])) {
            let replaced = ["ascii", "hAnsi", "cs", "asciiTheme", "hAnsiTheme", "cstheme"];
            if !replaced.contains(&name.rsplit(':').next().unwrap_or("")) {
                let quote = if value.contains('"') { '\'' } else { '"' };
                fonts += &format!(" {name}={quote}{value}{quote}");
            }
        }
        set("rFonts", fonts + "/>");

        // Without a size it is 10 points.
        let size = look.size.as_deref().unwrap_or("20");
        if size != look.size_cs.as_deref().unwrap_or("20") {
            set("szCs", format!("<{w}szCs {w}val=\"{}\"/>", escape(size)));
        }
        let switch = |name: &str, on: bool| match on {
            true => format!("<{w}{name}/>"),
            false => format!("<{w}{name} {w}val=\"0\"/>"),
        };
        let (bold, italic) = (look.bold.unwrap_or(false), look.italic.unwrap_or(false));
        if bold != look.bold_cs.unwrap_or(false) {
            set("bCs", switch("bCs", bold));
        }
        if italic != look.italic_cs.unwrap_or(false) {
            set("iCs", switch("iCs", italic));
        }
        let children: String = children.into_iter().map(|c| c.1).collect();
        format!("<{w}rPr>{children}</{w}rPr>")
    }
}

impl<'a> Paragraph<'a> {
    fn new(open: Token<'a>) -> Paragraph<'a> {
        Paragraph {
            open,
            style: None,
            base: None,
            props: None,
            mark: None,
            mark_at: open.end,
            numbered: None,
            runs: Vec::new(),
            in_run: false,
            stretch: Vec::new(),
            changed: false,
        }
    }
}

// ---- text that is cut into runs ----

/// Whether a character of Unicode Bangla hangs on the one before it.
fn hangs(c: char) -> bool {
    matches!(c, '\u{0981}'..='\u{0983}' | '\u{09BC}' | '\u{09BE}'..='\u{09CD}' | '\u{09D7}' | '\u{200C}' | '\u{200D}')
}

/// Bijoy text that is in pieces, as Word cuts it into runs wherever it likes:
/// the Unicode of each piece, and what could not be converted.
///
/// Bijoy has some vowel signs before their consonant and the reph after it, so
/// the pieces cannot be converted one by one. A cut inside a letter moves to
/// where the two sides are whole.
fn convert_pieces(pieces: &[&str]) -> (Vec<String>, Vec<char>) {
    let text: Vec<char> = pieces.iter().flat_map(|piece| piece.chars()).collect();
    let mut out = Vec::with_capacity(pieces.len());
    let mut unknown = Vec::new();
    let (mut from, mut end) = (0, 0);
    for (i, piece) in pieces.iter().enumerate() {
        end += piece.chars().count();
        let to = if i + 1 == pieces.len() { text.len() } else { cut_near(&text, from, end) };
        let converted = convert(&text[from..to]);
        out.push(converted.text);
        unknown.extend(converted.unknown);
        from = to;
    }
    (out, unknown)
}

fn convert(bijoy: &[char]) -> bijoy::Converted {
    bijoy::to_unicode(&bijoy.iter().collect::<String>())
}

/// The place at or near `at`, and not before `from`, where `text` can be cut:
/// both sides converted by themselves give what the whole gives, and the
/// second does not begin with a sign that belongs to the first.
fn cut_near(text: &[char], from: usize, at: usize) -> usize {
    if at <= from {
        return from;
    }
    // Words are converted one by one, so nothing outside this one matters. The
    // converter reads U+0085 as the … of Windows, which is a letter of Bijoy.
    let space = |c: &char| c.is_whitespace() && *c != '\u{85}';
    let start = text[..at].iter().rposition(space).map_or(0, |i| i + 1).max(from);
    let stop = text[at..].iter().position(space).map_or(text.len(), |i| at + i);
    if at == start || at == stop {
        return at;
    }
    let near = start.max(at.saturating_sub(NEAR))..stop.min(at + NEAR);
    let whole = convert(&text[near.clone()]).text;
    let fits = |cut: usize| {
        let (left, right) = (convert(&text[near.start..cut]).text, convert(&text[cut..near.end]).text);
        !right.starts_with(hangs) && !left.ends_with(['\u{09CD}', '\u{200D}']) && left + &right == whole
    };
    let around = (0..=MAX_SHIFT).flat_map(|by| [at + by, at.wrapping_sub(by)]);
    let found = around.filter(|cut| near.start < *cut && *cut < near.end).find(|cut| fits(*cut));
    // If all else fails the word goes to one side whole.
    found.unwrap_or(if stop - at <= at - start { stop } else { start })
}

#[cfg(test)]
mod tests;
