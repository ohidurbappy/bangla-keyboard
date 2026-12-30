use super::*;

const W: &str = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"";

/// Text is Calibri by default. "Bangla" and what is based on it are SutonnyMJ.
fn styles() -> Styles {
    let styles = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Bangla"><w:name w:val="Bangla"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="both"/></w:pPr><w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ"/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading"><w:name w:val="Bangla heading"/><w:basedOn w:val="Bangla"/><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="English"><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Loud"><w:basedOn w:val="Louder"/><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Louder"><w:basedOn w:val="Loud"/><w:rPr><w:b/><w:bCs/></w:rPr></w:style>
<w:style w:type="table" w:styleId="Grid"><w:tblStylePr w:type="firstRow"><w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ"/></w:rPr></w:tblStylePr></w:style>
</w:styles>"#
    );
    let theme = r#"<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Cambria"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/></a:minorFont></a:fontScheme></a:themeElements></a:theme>"#;
    Styles::read(&styles, theme)
}

const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n";

/// Convert what stands in the body of a document.
fn convert_with(styles: &Styles, body: &str) -> (String, Summary) {
    let start = format!("{HEAD}<w:document {W}><w:body>");
    let end = "<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/></w:sectPr></w:body></w:document>";
    let (out, summary) = to_unicode(&format!("{start}{body}{end}"), styles, "Nikosh");
    let body = out.strip_prefix(&start).and_then(|out| out.strip_suffix(end)).expect("the rest is as it was");
    (body.to_string(), summary)
}

fn convert(body: &str) -> String {
    convert_with(&styles(), body).0
}

/// What a converted run gets for its font.
const NIKOSH: &str = r#"<w:rFonts w:ascii="Nikosh" w:hAnsi="Nikosh" w:cs="Nikosh"/>"#;
/// A run in SutonnyMJ by itself.
const MJ: &str = r#"<w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ" w:cs="SutonnyMJ"/></w:rPr>"#;
const NOW: &str = r#"<w:rPr><w:rFonts w:ascii="Nikosh" w:hAnsi="Nikosh" w:cs="Nikosh"/></w:rPr>"#;

#[test]
fn knows_bijoy_fonts_by_name() {
    for name in ["SutonnyMJ", "sutonnymj", " SushreeMJ ", "KarnaphuliMJ", "SutonnyCMJ"] {
        assert!(is_bijoy_font(name), "{name}");
    }
    for name in ["SutonnyOMJ", "Sutonnyomj", "Nikosh", "MJ Sans", ""] {
        assert!(!is_bijoy_font(name), "{name}");
    }
}

#[test]
fn converts_a_run_with_its_own_font() {
    let body = format!(
        "<w:p w:rsidR=\"00A1\"><w:r>{}<w:t>Avgvi †mvbvi evsjv</w:t></w:r></w:p>",
        r#"<w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ" w:cs="SutonnyMJ"/><w:sz w:val="28"/></w:rPr>"#
    );
    let (out, summary) = convert_with(&styles(), &body);
    // The size for complex scripts was that of the defaults.
    let props = format!(r#"<w:rPr>{NIKOSH}<w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>"#);
    assert_eq!(out, format!("<w:p w:rsidR=\"00A1\"><w:r>{props}<w:t>আমার সোনার বাংলা</w:t></w:r></w:p>"));
    assert_eq!(summary, Summary { paragraphs: 1, fields: 0, fonts: vec!["SutonnyMJ".into()], unknown: vec![] });
}

#[test]
fn takes_the_font_from_the_style_of_the_paragraph() {
    let out = convert(
        r#"<w:p><w:pPr><w:pStyle w:val="Bangla"/><w:jc w:val="center"/></w:pPr><w:r><w:t>evsjv</w:t></w:r></w:p>"#,
    );
    let props = format!(r#"<w:rPr>{NIKOSH}<w:szCs w:val="28"/></w:rPr>"#);
    // The mark at the end of the paragraph gets the font too.
    assert_eq!(
        out,
        format!(
            r#"<w:p><w:pPr><w:pStyle w:val="Bangla"/><w:jc w:val="center"/>{props}</w:pPr><w:r>{props}<w:t>বাংলা</w:t></w:r></w:p>"#
        )
    );
}

#[test]
fn follows_what_a_style_is_based_on() {
    let out = convert(r#"<w:p><w:pPr><w:pStyle w:val="Heading"/></w:pPr><w:r><w:t>evsjv</w:t></w:r></w:p>"#);
    // Bold, and 18 points for both kinds of script already.
    let props = format!("<w:rPr>{NIKOSH}<w:bCs/></w:rPr>");
    assert_eq!(
        out,
        format!(r#"<w:p><w:pPr><w:pStyle w:val="Heading"/>{props}</w:pPr><w:r>{props}<w:t>বাংলা</w:t></w:r></w:p>"#)
    );
    // Styles that are based on each other do not keep it busy for ever.
    let out = convert(
        r#"<w:p><w:r><w:rPr><w:rStyle w:val="Loud"/><w:rFonts w:ascii="SutonnyMJ"/></w:rPr><w:t>evsjv</w:t></w:r></w:p>"#,
    );
    assert_eq!(
        out,
        format!(r#"<w:p><w:r><w:rPr><w:rStyle w:val="Loud"/>{NIKOSH}<w:iCs/></w:rPr><w:t>বাংলা</w:t></w:r></w:p>"#)
    );
}

#[test]
fn looks_up_fonts_of_the_theme() {
    let body = "<w:p><w:r><w:t>evsjv</w:t></w:r></w:p>";
    assert_eq!(convert(body), body);
    let themed = |font: &str| {
        let styles = format!(
            r#"<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:ascii="Arial"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>"#
        );
        let theme = format!(
            r#"<a:theme><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="{font}"/></a:minorFont></a:theme>"#
        );
        Styles::read(&styles, &theme)
    };
    assert_eq!(convert_with(&themed("Calibri"), body).0, body);
    let props = format!("<w:rPr>{NIKOSH}</w:rPr>");
    assert_eq!(
        convert_with(&themed("SutonnyMJ"), body).0,
        format!("<w:p><w:pPr>{props}</w:pPr><w:r>{props}<w:t>বাংলা</w:t></w:r></w:p>")
    );
    // A font named in the run counts for more, and a theme font there for more still.
    let own = r#"<w:p><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr><w:t>evsjv</w:t></w:r></w:p>"#;
    assert!(convert_with(&themed("SutonnyMJ"), own).0.contains("evsjv"));
    let own = r#"<w:p><w:r><w:rPr><w:rFonts w:ascii="SutonnyMJ" w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/></w:rPr><w:t>evsjv</w:t></w:r></w:p>"#;
    assert!(convert_with(&themed("SutonnyMJ"), own).0.contains("evsjv"));
}

#[test]
fn leaves_english_alone() {
    // In a font of its own, by a character style, and where the paragraph is not Bijoy at all.
    let english = [
        r#"<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/></w:rPr><w:t xml:space="preserve"> Road No. 5 </w:t></w:r>"#,
        r#"<w:r><w:rPr><w:rStyle w:val="English"/><w:b/></w:rPr><w:t>Avgvi</w:t></w:r>"#,
    ];
    for english in english {
        let out = convert(&format!(
            r#"<w:p><w:pPr><w:pStyle w:val="Bangla"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:pPr><w:r><w:t>evwo</w:t></w:r>{english}<w:r><w:t>XvKv</w:t></w:r></w:p>"#
        ));
        let props = format!(r#"<w:rPr>{NIKOSH}<w:szCs w:val="28"/></w:rPr>"#);
        let home = "বা\u{09DC}ি";
        assert_eq!(
            out,
            format!(
                r#"<w:p><w:pPr><w:pStyle w:val="Bangla"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:pPr><w:r>{props}<w:t>{home}</w:t></w:r>{english}<w:r>{props}<w:t>ঢাকা</w:t></w:r></w:p>"#
            )
        );
    }
    let plain = "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Avgvi †mvbvi evsjv</w:t></w:r></w:p><w:p/>";
    let (out, summary) = convert_with(&styles(), plain);
    assert_eq!((out.as_str(), summary), (plain, Summary::default()));
}

#[test]
fn keeps_letters_whole_where_runs_cut_them() {
    let bold = r#"<w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ"/><w:b/></w:rPr>"#;
    let bold_now = format!("<w:rPr>{NIKOSH}<w:b/><w:bCs/></w:rPr>");
    let run = |props: &str, text: &str| format!("<w:r>{props}<w:t>{text}</w:t></w:r>");
    // What Word puts between the pieces of a word that it has checked.
    let between = "<w:proofErr w:type=\"spellStart\"/><w:bookmarkStart w:id=\"0\" w:name=\"here\"/>";
    for (first, second, first_now, second_now) in [
        // ি before its consonant: wK Zve
        ("w", "KZve", "কি", "তাব"),
        // The reph after its consonant: Kg ©
        ("Kg", "©", "ক", "র্ম"),
        // ে and া around the consonant: †K v
        ("†K", "v", "কো", ""),
        ("†", "Kv", "", "কো"),
        // A conjunct of two codes: š Í
        ("Avš", "ÍR©vwZK", "আন্ত", "র্জাতিক"),
        // Nothing to move
        ("Avgvi ", "evsjv", "আমার ", "বাংলা"),
        ("Avgvi", " evsjv", "আমার", " বাংলা"),
        ("Avg", "vi", "আমা", "র"),
    ] {
        let space = |text: &str| if text.trim() == text { "<w:t>" } else { "<w:t xml:space=\"preserve\">" }.to_string();
        let piece = |props: &str, text: &str| format!("<w:r>{props}{}{text}</w:t></w:r>", space(text));
        let out = convert(&format!("<w:p>{}{between}{}</w:p>", piece(bold, first), piece(MJ, second)));
        // An empty run is nothing to worry about.
        let expected = format!(
            "<w:p><w:r>{bold_now}{}{first_now}</w:t></w:r>{between}<w:r>{NOW}{}{second_now}</w:t></w:r></w:p>",
            space(first),
            space(second)
        );
        assert_eq!(out, expected, "{first} + {second}");
    }
    // Three runs in one word.
    let out = convert(&format!("<w:p>{}{}{}</w:p>", run(MJ, "w"), run(bold, "Kg"), run(MJ, "©")));
    assert_eq!(out, format!("<w:p>{}{}{}</w:p>", run(NOW, "কি"), run(&bold_now, "র্ম"), run(NOW, "")));
}

#[test]
fn cuts_change_no_text() {
    let texts = [
        "Avgvi †mvbvi evsjv, Avwg †Zvgvq fv‡jvevwm|",
        "KZ…©cÿ AvšÍR©vwZK cÖ¯‘Z wkÿv_©x‡`i Rb¨ †K›`ªxq e¨e¯’v wb‡q‡Q",
        "MYcÖRvZš¿x evsjv‡`k miKvi, ¯^v¯’¨ I cwievi Kj¨vY gš¿Yvjq 2024-25 A_©eQi",
        "ˆ`wbK †mŠRb¨ ms¯‹…wZ ‰eVK ¯’vbxq miKvi wefvM †gvt Avãyi iwng (Senior Officer) †K ejv n‡jv",
    ];
    let mut next = numbers();
    for text in texts {
        let chars: Vec<char> = text.chars().collect();
        let whole = bijoy::to_unicode(text).text;
        for round in 0..400 {
            // One cut at each place in turn, then more and more of them anywhere.
            let mut cuts: Vec<usize> = match round < chars.len() {
                true => vec![round],
                false => (0..1 + next(8)).map(|_| next(chars.len() + 1)).collect(),
            };
            cuts.sort_unstable();
            let mut pieces = Vec::new();
            let mut from = 0;
            for cut in cuts.into_iter().chain([chars.len()]) {
                pieces.push(chars[from..cut].iter().collect::<String>());
                from = cut;
            }
            let pieces: Vec<&str> = pieces.iter().map(String::as_str).collect();
            let (converted, _) = convert_pieces(&pieces);
            assert_eq!(converted.len(), pieces.len());
            assert_eq!(converted.concat(), whole, "{pieces:?}");
            for (piece, now) in pieces.iter().zip(&converted) {
                // No sign without its letter, and no letter that waits for the next.
                assert!(
                    !now.starts_with(hangs) && !now.ends_with(['\u{09CD}', '\u{200D}']),
                    "{pieces:?}: {converted:?}"
                );
                // A space stays in its run: letters move only inside a word.
                assert_eq!(piece.matches(' ').count(), now.matches(' ').count(), "{pieces:?}: {converted:?}");
            }
        }
    }
}

#[test]
fn does_not_join_over_what_shows() {
    let run = |inside: &str| format!("<w:p><w:r>{MJ}{inside}</w:r></w:p>");
    for (between, shows) in [
        ("<w:tab/>", true),
        ("<w:br/>", true),
        ("<w:br w:type=\"page\"/>", true),
        ("<w:noBreakHyphen/>", true),
        ("<w:sym w:font=\"Wingdings\" w:char=\"F0FC\"/>", true),
        ("<w:footnoteReference w:id=\"2\"/>", true),
        ("<w:drawing><wp:inline><a:graphic/></wp:inline></w:drawing>", true),
        ("<w:lastRenderedPageBreak/>", false),
    ] {
        let out = convert(&run(&format!("<w:t>†</w:t>{between}<w:t>K</w:t>")));
        let expected = if shows { ["ে", "ক"] } else { ["কে", ""] };
        let now = format!("<w:p><w:r>{NOW}<w:t>{}</w:t>{between}<w:t>{}</w:t></w:r></w:p>", expected[0], expected[1]);
        assert_eq!(out, now, "{between}");
    }
    // A run in another font is in the way too, unless there is nothing in it.
    let other = |text: &str| format!("<w:r><w:rPr><w:rFonts w:ascii=\"Arial\"/></w:rPr>{text}</w:r>");
    let pieces = |between: &str| format!("<w:p><w:r>{MJ}<w:t>†</w:t></w:r>{between}<w:r>{MJ}<w:t>K</w:t></w:r></w:p>");
    assert!(convert(&pieces(&other("<w:t>a</w:t>"))).contains("<w:t>ে</w:t>"));
    assert!(convert(&pieces(&other("<w:t></w:t>"))).contains("<w:t>কে</w:t>"));
    assert!(convert(&pieces(&other(""))).contains("<w:t>কে</w:t>"));
    assert!(convert(&pieces("<m:oMath><m:r><m:t>x</m:t></m:r></m:oMath>")).contains("<w:t>ে</w:t>"));
    // Not over the end of a paragraph either.
    let out = convert(&format!("<w:p><w:r>{MJ}<w:t>†</w:t></w:r></w:p><w:p><w:r>{MJ}<w:t>K</w:t></w:r></w:p>"));
    assert!(out.contains("<w:t>ে</w:t>") && out.contains("<w:t>ক</w:t>"), "{out}");
}

#[test]
fn reads_past_deleted_text() {
    let deleted = format!(
        r#"<w:del w:id="1" w:author="A"><w:r>{MJ}<w:delText>Avwg</w:delText></w:r></w:del><w:moveFrom w:id="2"><w:r>{MJ}<w:t>Avwg</w:t></w:r></w:moveFrom>"#
    );
    let out = convert(&format!(
        "<w:p><w:r>{MJ}<w:t>†</w:t></w:r>{deleted}<w:ins w:id=\"3\"><w:r>{MJ}<w:t>K</w:t></w:r></w:ins></w:p>"
    ));
    assert_eq!(
        out,
        format!(
            "<w:p><w:r>{NOW}<w:t>কে</w:t></w:r>{deleted}<w:ins w:id=\"3\"><w:r>{NOW}<w:t></w:t></w:r></w:ins></w:p>"
        )
    );
    // What the properties were before a change is not what they are.
    let changed =
        r#"<w:rPr><w:b/><w:rPrChange w:id="4"><w:rPr><w:rFonts w:ascii="SutonnyMJ"/></w:rPr></w:rPrChange></w:rPr>"#;
    let body = format!("<w:p><w:r>{changed}<w:t>Avwg</w:t></w:r></w:p>");
    assert_eq!(convert(&body), body);
    let changed = r#"<w:rPr><w:rFonts w:ascii="SutonnyMJ"/><w:b/><w:rPrChange w:id="4"><w:rPr><w:rFonts w:ascii="Arial"/></w:rPr></w:rPrChange></w:rPr>"#;
    let now = format!(
        r#"<w:rPr>{NIKOSH}<w:b/><w:bCs/><w:rPrChange w:id="4"><w:rPr><w:rFonts w:ascii="Arial"/></w:rPr></w:rPrChange></w:rPr>"#
    );
    assert_eq!(
        convert(&format!("<w:p><w:r>{changed}<w:t>Avwg</w:t></w:r></w:p>")),
        format!("<w:p><w:r>{now}<w:t>আমি</w:t></w:r></w:p>")
    );
}

/// The runs of a field: its code, and what it shows.
fn field(code: &str, result: &str) -> String {
    let mark = |kind: &str| format!("<w:r>{MJ}<w:fldChar w:fldCharType=\"{kind}\"/></w:r>");
    format!(
        "{}<w:r>{MJ}<w:instrText xml:space=\"preserve\"> {code} </w:instrText></w:r>{}{result}{}",
        mark("begin"),
        mark("separate"),
        mark("end")
    )
}

#[test]
fn leaves_what_word_writes_itself() {
    let text = |text: &str| format!("<w:r>{MJ}<w:t>{text}</w:t></w:r>");
    let now = |text: &str| format!("<w:r>{NOW}<w:t>{text}</w:t></w:r>");
    for code in
        ["PAGE", "NUMPAGES", "page \\* MERGEFORMAT", "SEQ Figure \\* ARABIC", "DATE \\@ \"d MMMM yyyy\"", "=5+7", ""]
    {
        let page = field(code, &text("12"));
        let (out, summary) = convert_with(&styles(), &format!("<w:p>{}{page}{}</w:p>", text("c„ôv"), text("†_‡K")));
        assert_eq!(out, format!("<w:p>{}{page}{}</w:p>", now("পৃষ্ঠা"), now("থেকে")), "{code}");
        assert_eq!(summary.fields, 1, "{code}");
    }
    // The text of these is the document's own.
    for code in
        ["HYPERLINK \"https://example.com/Avwg\"", "REF _Ref123 \\h", "STYLEREF  \"Heading 1\"", "FORMTEXT", "toc \\o"]
    {
        let (out, summary) = convert_with(&styles(), &format!("<w:p>{}</w:p>", field(code, &text("Avwg"))));
        assert_eq!(out, format!("<w:p>{}</w:p>", field(code, &now("আমি"))), "{code}");
        assert_eq!(summary.fields, 0);
    }
    // A table of contents: titles are text, page numbers are not, and it goes on over paragraphs.
    let entry = |title: &str, page: &str| format!("{title}<w:r>{MJ}<w:tab/></w:r>{}", field("PAGEREF _Toc1 \\h", page));
    let toc = field(
        "TOC \\o \"1-3\"",
        &format!(
            "{}</w:p><w:p>{}</w:p><w:p>",
            entry(&text("f‚wgKv"), &text("1")),
            field("HYPERLINK \\l \"_Toc2\"", &entry(&text("BwZnvm"), &text("15")))
        ),
    );
    let (out, summary) = convert_with(&styles(), &format!("<w:p>{toc}</w:p><w:p>{}</w:p>", text("†kl")));
    let toc_now = toc.replace(&text("f‚wgKv"), &now("ভূমিকা")).replace(&text("BwZnvm"), &now("ইতিহাস"));
    assert_eq!(out, format!("<w:p>{toc_now}</w:p><w:p>{}</w:p>", now("শেষ")));
    assert_eq!((summary.paragraphs, summary.fields), (3, 2));
    // The short way to write a field.
    let simple =
        |code: &str, result: &str| format!("<w:p><w:fldSimple w:instr=\" {code} \">{result}</w:fldSimple></w:p>");
    let (out, summary) = convert_with(&styles(), &simple("PAGE", &text("7")));
    assert_eq!((out, summary.fields), (simple("PAGE", &text("7")), 1));
    assert_eq!(convert(&simple("REF a", &text("Avwg"))), simple("REF a", &now("আমি")));
    // Nothing is counted where nothing would have changed.
    let (_, summary) = convert_with(&styles(), &format!("<w:p>{}</w:p>", field("PAGE", &text("-"))));
    assert_eq!(summary.fields, 0);
    // The code of a field is never text, whatever it has in it.
    let code = format!("<w:p>{}</w:p>", field("IF 1 = 1 \"Avwg\"", ""));
    assert_eq!(convert(&code), code);
}

#[test]
fn reads_and_writes_special_characters() {
    let run = |text: &str| format!("<w:p><w:r>{MJ}<w:t>{text}</w:t></w:r></w:p>");
    for (bijoy, unicode) in [
        ("ivg &amp; iwng", "রাম &amp; রহিম"),
        ("1 &lt; 2 &gt; 0", "১ &lt; ২ &gt; ০"),
        ("&#8225;K &#x2021;K", "কে কে"),
        ("&quot;Avwg&quot; I &apos;Zzwg&apos;", "&quot;আমি&quot; ও 'তুমি'"),
    ] {
        assert_eq!(convert(&run(bijoy)), convert(&run("G")).replace('এ', unicode), "{bijoy}");
    }
    // What is not understood is not touched.
    for odd in ["Avwg &nbsp; Zzwg", "Avwg &#xFFFFFFF; Zzwg", "Avwg &amp Zzwg", "<![CDATA[Avwg]]>", "Avwg<w:x/>Zzwg"] {
        assert_eq!(convert(&run(odd)), run(odd), "{odd}");
    }
    // Spaces at the ends are only there if the file says so.
    let spaced = |open: &str, text: &str| format!("<w:p><w:r>{MJ}{open}{text}</w:t></w:r></w:p>");
    assert_eq!(convert(&spaced("<w:t>", " Avwg ")), convert(&spaced("<w:t>", "Avwg")));
    let preserved = "<w:t xml:space=\"preserve\">";
    assert_eq!(convert(&spaced(preserved, " Avwg ")), convert(&spaced(preserved, "G")).replace('এ', " আমি "));
    // A font name with a sign that XML needs for itself.
    let out = to_unicode(&run("Avwg"), &styles(), "A&B \"<Bangla>\"").0;
    assert!(out.contains(r#"w:cs="A&amp;B &quot;&lt;Bangla&gt;&quot;"/>"#), "{out}");
}

#[test]
fn gives_complex_scripts_the_look_of_the_text() {
    let run = |props: &str| format!("<w:p><w:r><w:rPr>{props}</w:rPr><w:t>evsjv</w:t></w:r></w:p>");
    let mj =
        r#"<w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ" w:eastAsia="Times New Roman" w:cs="Vrinda" w:hint="cs"/>"#;
    let nikosh =
        r#"<w:rFonts w:ascii="Nikosh" w:hAnsi="Nikosh" w:cs="Nikosh" w:eastAsia="Times New Roman" w:hint="cs"/>"#;
    for (had, has) in [
        // Size, bold and italic that were for other scripts only.
        (
            r#"<w:b/><w:i/><w:color w:val="FF0000"/><w:sz w:val="32"/><w:szCs w:val="20"/><w:u w:val="single"/>"#,
            r#"<w:b/><w:bCs/><w:i/><w:iCs/><w:color w:val="FF0000"/><w:sz w:val="32"/><w:szCs w:val="32"/><w:u w:val="single"/>"#,
        ),
        // Already the same: nothing to add.
        (r#"<w:b/><w:bCs/><w:sz w:val="22"/>"#, r#"<w:b/><w:bCs/><w:sz w:val="22"/>"#),
        // Turned off for the text, but on for complex scripts.
        (
            r#"<w:b w:val="0"/><w:bCs/><w:i w:val="false"/><w:iCs w:val="1"/>"#,
            r#"<w:b w:val="0"/><w:bCs w:val="0"/><w:i w:val="false"/><w:iCs w:val="0"/>"#,
        ),
        // In its place among the others, and before what records a change.
        (
            r#"<w:strike/><w:lang w:val="en-US"/><w14:ligatures w14:val="none"/><w:rPrChange w:id="1"><w:rPr/></w:rPrChange>"#,
            r#"<w:strike/><w:lang w:val="en-US"/><w14:ligatures w14:val="none"/><w:rPrChange w:id="1"><w:rPr/></w:rPrChange>"#,
        ),
        (r#"<w:i/><w:vertAlign w:val="superscript"/>"#, r#"<w:i/><w:iCs/><w:vertAlign w:val="superscript"/>"#),
        (
            r#"<w:sz w:val="40"/><w:lang w:val="en-US"/>"#,
            r#"<w:sz w:val="40"/><w:szCs w:val="40"/><w:lang w:val="en-US"/>"#,
        ),
    ] {
        assert_eq!(
            convert(&run(&format!("{mj}{had}"))),
            run(&format!("{nikosh}{has}")).replace("evsjv", "বাংলা"),
            "{had}"
        );
    }
    // The font goes after the style, if the run names none.
    let out = convert(
        r#"<w:p><w:pPr><w:pStyle w:val="Heading"/><w:rPr><w:rStyle w:val="Louder"/><w:lang w:val="bn"/></w:rPr></w:pPr></w:p>"#,
    );
    assert_eq!(
        out,
        format!(
            r#"<w:p><w:pPr><w:pStyle w:val="Heading"/><w:rPr><w:rStyle w:val="Louder"/>{NIKOSH}<w:iCs/><w:lang w:val="bn"/></w:rPr></w:pPr></w:p>"#
        )
    );
    // A size nowhere is 10 points, and so is 20 half points.
    let bare = Styles::read("", "");
    let small = format!(
        "<w:p><w:r>{}<w:t>K</w:t></w:r></w:p>",
        r#"<w:rPr><w:rFonts w:ascii="SutonnyMJ"/><w:szCs w:val="20"/></w:rPr>"#
    );
    assert!(convert_with(&bare, &small).0.contains(&format!(r#"<w:rPr>{NIKOSH}<w:szCs w:val="20"/></w:rPr>"#)));
    let small = small.replace("\"20\"", "\"24\"");
    assert!(convert_with(&bare, &small).0.contains(&format!(r#"<w:rPr>{NIKOSH}<w:szCs w:val="20"/></w:rPr>"#)));
}

#[test]
fn gives_the_mark_of_a_paragraph_the_font() {
    let bangla = Styles::read(
        &format!(
            r#"<w:styles {W}><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:rPr><w:rFonts w:ascii="SutonnyMJ"/></w:rPr></w:style></w:styles>"#
        ),
        "",
    );
    let mark = format!("<w:rPr>{NIKOSH}</w:rPr>");
    for (had, has) in [
        ("<w:p/>".to_string(), format!("<w:p><w:pPr>{mark}</w:pPr></w:p>")),
        ("<w:p w:rsidR=\"00B2\" />".to_string(), format!("<w:p w:rsidR=\"00B2\" ><w:pPr>{mark}</w:pPr></w:p>")),
        ("<w:p></w:p>".to_string(), format!("<w:p><w:pPr>{mark}</w:pPr></w:p>")),
        ("<w:p><w:pPr/></w:p>".to_string(), format!("<w:p><w:pPr>{mark}</w:pPr></w:p>")),
        (
            "<w:p><w:pPr><w:jc w:val=\"center\"/><w:sectPr><w:pgSz w:w=\"1\"/></w:sectPr></w:pPr></w:p>".to_string(),
            format!("<w:p><w:pPr><w:jc w:val=\"center\"/>{mark}<w:sectPr><w:pgSz w:w=\"1\"/></w:sectPr></w:pPr></w:p>"),
        ),
        (
            "<w:p><w:pPr><w:pPrChange w:id=\"1\"><w:pPr><w:rPr/></w:pPr></w:pPrChange></w:pPr></w:p>".to_string(),
            format!("<w:p><w:pPr>{mark}<w:pPrChange w:id=\"1\"><w:pPr><w:rPr/></w:pPr></w:pPrChange></w:pPr></w:p>"),
        ),
        (
            "<w:p><w:pPr><w:rPr><w:ins w:id=\"1\"/><w:b/></w:rPr></w:pPr></w:p>".to_string(),
            format!("<w:p><w:pPr><w:rPr><w:ins w:id=\"1\"/>{NIKOSH}<w:b/><w:bCs/></w:rPr></w:pPr></w:p>"),
        ),
        // English that somebody wrote in this document.
        (
            "<w:p><w:pPr><w:rPr><w:rFonts w:ascii=\"Arial\"/></w:rPr></w:pPr></w:p>".to_string(),
            "<w:p><w:pPr><w:rPr><w:rFonts w:ascii=\"Arial\"/></w:rPr></w:pPr></w:p>".to_string(),
        ),
    ] {
        let (out, summary) = convert_with(&bangla, &had);
        assert_eq!(out, has);
        // That is no text.
        assert_eq!(summary, Summary::default());
    }
}

#[test]
fn leaves_the_mark_where_it_draws_a_number() {
    let styles = Styles::read(
        &format!(
            r#"<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="SutonnyMJ" w:hAnsi="SutonnyMJ"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:styleId="List"><w:pPr><w:keepNext/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:ind w:left="720"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Sublist"><w:basedOn w:val="List"/><w:pPr><w:ind w:left="1440"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="After"><w:basedOn w:val="List"/><w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr></w:style>
<w:style w:type="table" w:styleId="Grid"><w:tblStylePr w:type="firstRow"><w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr></w:tblStylePr></w:style>
</w:styles>"#
        ),
        "",
    );
    let text = format!("<w:r><w:rPr>{NIKOSH}</w:rPr><w:t>বাংলা</w:t></w:r>");
    let mark = format!("<w:rPr>{NIKOSH}</w:rPr>");
    let numbers = r#"<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>"#;
    let none = r#"<w:numPr><w:numId w:val="0"/></w:numPr>"#;
    for (props, now) in [
        // The digit before these would turn English in a Unicode font.
        (format!("<w:pPr>{numbers}<w:jc w:val=\"both\"/></w:pPr>"), None),
        (format!("<w:pPr>{numbers}<w:rPr><w:b/></w:rPr></w:pPr>"), None),
        ("<w:pPr><w:pStyle w:val=\"List\"/></w:pPr>".to_string(), None),
        ("<w:pPr><w:pStyle w:val=\"Sublist\"/></w:pPr>".to_string(), None),
        // Nothing before these.
        (String::new(), Some(format!("<w:pPr>{mark}</w:pPr>"))),
        (
            "<w:pPr><w:pStyle w:val=\"Grid\"/></w:pPr>".to_string(),
            Some(format!("<w:pPr><w:pStyle w:val=\"Grid\"/>{mark}</w:pPr>")),
        ),
        (
            "<w:pPr><w:pStyle w:val=\"After\"/></w:pPr>".to_string(),
            Some(format!("<w:pPr><w:pStyle w:val=\"After\"/>{mark}</w:pPr>")),
        ),
        (
            format!("<w:pPr><w:pStyle w:val=\"List\"/>{none}</w:pPr>"),
            Some(format!("<w:pPr><w:pStyle w:val=\"List\"/>{none}{mark}</w:pPr>")),
        ),
        // What it was before is nothing to go by.
        (
            format!("<w:pPr><w:pPrChange w:id=\"1\"><w:pPr>{numbers}</w:pPr></w:pPrChange></w:pPr>"),
            Some(format!("<w:pPr>{mark}<w:pPrChange w:id=\"1\"><w:pPr>{numbers}</w:pPr></w:pPrChange></w:pPr>")),
        ),
    ] {
        let (out, summary) = convert_with(&styles, &format!("<w:p>{props}<w:r><w:t>evsjv</w:t></w:r></w:p>"));
        // The text is converted all the same.
        assert_eq!(out, format!("<w:p>{}{text}</w:p>", now.as_ref().unwrap_or(&props)), "{props}");
        assert_eq!(summary.paragraphs, 1);
    }
}

#[test]
fn leaves_unicode_as_it_looks() {
    // Word drew this with the font for complex scripts, and still does.
    let unicode = format!("<w:p><w:r>{MJ}<w:t>আমার সোনার বাংলা</w:t></w:r></w:p>");
    let (out, summary) = convert_with(&styles(), &unicode);
    assert_eq!((out, summary), (unicode, Summary::default()));
    // With Bijoy beside it in one run there is no way but to change the look.
    let out = convert(&format!("<w:p><w:r>{MJ}<w:t>আমার †mvbvi</w:t></w:r></w:p>"));
    assert_eq!(out, format!("<w:p><w:r>{NOW}<w:t>আমার সোনার</w:t></w:r></w:p>"));
    // Punctuation and spaces go with the text around them.
    let out = convert(&format!(
        "<w:p><w:r>{MJ}<w:t>Avwg</w:t></w:r><w:r>{MJ}<w:t xml:space=\"preserve\"> - </w:t></w:r></w:p>"
    ));
    assert_eq!(
        out,
        format!("<w:p><w:r>{NOW}<w:t>আমি</w:t></w:r><w:r>{NOW}<w:t xml:space=\"preserve\"> - </w:t></w:r></w:p>")
    );
}

#[test]
fn converts_text_boxes_in_both_their_forms() {
    let text_box = |text: &str, props: &str| {
        format!(
            "<w:p><w:r><w:rPr><w:noProof/></w:rPr><mc:AlternateContent><mc:Choice Requires=\"wps\"><w:drawing><wps:txbx><w:txbxContent>\
             <w:p><w:r>{props}<w:t>{text}</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict>\
             <v:textbox><w:txbxContent><w:p><w:r>{props}<w:t>{text}</w:t></w:r></w:p></w:txbxContent></v:textbox></w:pict>\
             </mc:Fallback></mc:AlternateContent></w:r><w:r>{props}<w:t>{text}</w:t></w:r></w:p>"
        )
    };
    let (out, summary) = convert_with(&styles(), &text_box("evsjv", MJ));
    assert_eq!(out, text_box("বাংলা", NOW));
    assert_eq!(summary.paragraphs, 3);
}

#[test]
fn reports_what_it_did() {
    let run =
        |font: &str, text: &str| format!("<w:r><w:rPr><w:rFonts w:hAnsi=\"{font}\"/></w:rPr><w:t>{text}</w:t></w:r>");
    let body = format!(
        "<w:tbl><w:tr><w:tc><w:tcPr><w:tcW w:w=\"1\"/></w:tcPr><w:p>{}{}</w:p></w:tc><w:tc><w:p>{}</w:p><w:p>{}</w:p></w:tc></w:tr></w:tbl>",
        run("SutonnyMJ", "Avwg ¶ Zzwg"),
        run("Arial", "Avwg"),
        run("SushreeMJ", "evsjv Ω"),
        run("SutonnyMJ", "-"),
    );
    let (_, summary) = convert_with(&styles(), &body);
    assert_eq!(
        summary,
        Summary { paragraphs: 2, fields: 0, fonts: vec!["SutonnyMJ".into(), "SushreeMJ".into()], unknown: vec!['Ω'] }
    );
}

#[test]
fn works_with_another_prefix() {
    let part = r#"<x:hdr xmlns:x="http://purl.oclc.org/ooxml/wordprocessingml/main" xmlns:w="urn:other"><x:p><x:r><x:rPr><x:rFonts x:ascii="SutonnyMJ"/><x:sz x:val="30"/></x:rPr><x:t>evsjv</x:t></x:r><w:r><w:t>evsjv</w:t></w:r></x:p></x:hdr>"#;
    let (out, summary) = to_unicode(part, &Styles::read("", ""), "Kalpurush");
    assert_eq!(
        out,
        r#"<x:hdr xmlns:x="http://purl.oclc.org/ooxml/wordprocessingml/main" xmlns:w="urn:other"><x:p><x:r><x:rPr><x:rFonts x:ascii="Kalpurush" x:hAnsi="Kalpurush" x:cs="Kalpurush"/><x:sz x:val="30"/><x:szCs x:val="30"/></x:rPr><x:t>বাংলা</x:t></x:r><w:r><w:t>evsjv</w:t></w:r></x:p></x:hdr>"#
    );
    assert_eq!(summary.paragraphs, 1);
}

#[test]
fn changes_nothing_else() {
    // As other programs write it: line breaks, comments, single quotes, and a > in a value.
    let part = format!(
        "{HEAD}<!-- made by hand -->\n<w:document {W} >\n  <w:body>\n    <w:p w:rsidR='00A&gt;' w:name=\"a>b\">\n      <w:pPr>\n        <w:pStyle w:val = 'Bangla' />\n      </w:pPr>\n      <w:r>\n        <w:rPr>\n          <w:b />\n        </w:rPr>\n        <w:t>evsjv</w:t>\n      </w:r>\n    </w:p>\n  </w:body>\n</w:document>\n"
    );
    let (out, _) = to_unicode(&part, &styles(), "Nikosh");
    let props = format!(r#"{NIKOSH}<w:b /><w:bCs/><w:szCs w:val="28"/>"#);
    let expected = part
        .replace("<w:rPr>\n          <w:b />\n        </w:rPr>", &format!("<w:rPr>{props}</w:rPr>"))
        .replace("evsjv", "বাংলা")
        .replace("\n      </w:pPr>", &format!("\n      <w:rPr>{NIKOSH}<w:szCs w:val=\"28\"/></w:rPr></w:pPr>"));
    assert_eq!(out, expected);
}

/// Deterministic, so that a failure can be repeated.
fn numbers() -> impl FnMut(usize) -> usize {
    let mut state = 0x2545_F491_4F6C_DD1D_u64;
    move |below| {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state % below as u64) as usize
    }
}

#[test]
fn takes_anything() {
    let whole = format!(
        "{HEAD}<w:document {W}><w:body><w:p><w:pPr><w:pStyle w:val=\"Bangla\"/><w:rPr><w:b/></w:rPr></w:pPr>{}<w:r>{MJ}<w:t xml:space=\"preserve\">ivg &amp; iwng </w:t><w:tab/><w:t>†</w:t></w:r><w:r><w:t>K</w:t></w:r><w:fldSimple w:instr=\"PAGE\"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p><w:p/></w:body></w:document>",
        field("TOC", "<w:r><w:t>Avwg</w:t></w:r>")
    );
    let styles = styles();
    // Cut short anywhere.
    for (end, _) in whole.char_indices() {
        to_unicode(&whole[..end], &styles, "Nikosh");
        Styles::read(&whole[..end], &whole[..end]);
    }
    // And in disorder.
    let pieces: Vec<&str> = whole.split_inclusive(['>', ' ', '"']).collect();
    let mut next = numbers();
    for _ in 0..3000 {
        let mixed: String = (0..next(40)).map(|_| pieces[next(pieces.len())]).collect();
        to_unicode(&mixed, &styles, "Nikosh");
        Styles::read(&mixed, &mixed);
    }
    let (out, _) = to_unicode(&whole, &styles, "Nikosh");
    assert!(out.contains("রাম &amp; রহিম ") && out.contains("কে") && out.contains("আমি"), "{out}");
}

#[test]
fn is_quick_enough() {
    let paragraph = format!(
        "<w:p><w:pPr><w:pStyle w:val=\"Bangla\"/></w:pPr><w:r>{MJ}<w:t xml:space=\"preserve\">Avgvi †mvbvi evsjv, Avwg †Zvgvq fv‡jvevwm| </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>wPiw`b †Zvgvi AvKvk, †Zvgvi evZvm, Avgvi cÖv‡Y evRvq euvwk|</w:t></w:r></w:p>"
    );
    let part = format!("<w:document {W}><w:body>{}</w:body></w:document>", paragraph.repeat(20_000));
    let start = std::time::Instant::now();
    let (out, summary) = to_unicode(&part, &styles(), "Nikosh");
    assert_eq!(summary.paragraphs, 20_000);
    assert!(out.len() > part.len());
    // Six megabytes take a quarter of a second; this is for a slow machine without optimisation.
    assert!(start.elapsed().as_secs() < 30, "{:?}", start.elapsed());
}
