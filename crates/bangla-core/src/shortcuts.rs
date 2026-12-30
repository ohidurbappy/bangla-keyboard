//! Shortcuts of the user's own: a few letters that write a text, as `addr`
//! writes an address.
//!
//! They are what the user said, not what was learned from the typing, so
//! nothing here is weighed, forgotten or cleared along with the learned words.

use std::collections::BTreeMap;
use std::ops::Bound;

/// The longest a shortcut may be, in letters.
pub const MAX_LETTERS: usize = 20;
/// The longest text one may write, in characters.
pub const MAX_TEXT: usize = 500;
/// More than anybody remembers.
pub const MAX_SHORTCUTS: usize = 500;

/// The text by its letters, in the order of the letters.
#[derive(Default)]
pub struct Shortcuts(BTreeMap<String, String>);

impl Shortcuts {
    /// One per line: the letters, a tab, the text. A line that is no shortcut is
    /// skipped, and so are those past the limit. The later of two lines with the
    /// same letters counts.
    pub fn parse(data: &str) -> Shortcuts {
        let mut all = BTreeMap::new();
        for (letters, text) in data.lines().filter_map(|line| line.split_once('\t')) {
            let text = text.trim();
            // A tab or a line break in the text would be a key in the program
            // it is written into.
            let letters_fit =
                (1..=MAX_LETTERS).contains(&letters.len()) && letters.bytes().all(|b| b.is_ascii_alphabetic());
            let text_fits = !text.is_empty() && text.chars().count() <= MAX_TEXT && !text.contains(char::is_control);
            if letters_fit && text_fits && (all.len() < MAX_SHORTCUTS || all.contains_key(letters)) {
                all.insert(letters.to_string(), text.to_string());
            }
        }
        Shortcuts(all)
    }

    /// The lines that `parse` reads.
    pub fn to_text(&self) -> String {
        self.0.iter().map(|(letters, text)| format!("{letters}\t{text}\n")).collect()
    }

    /// What exactly these letters write. Capitals count: they choose letters in
    /// the fixed scheme, so `Bd` may be meant as a word where `bd` is a shortcut.
    pub fn get(&self, typed: &str) -> Option<&str> {
        self.0.get(typed).map(String::as_str)
    }

    /// The shortcuts that `typed` begins and does not finish, with their texts.
    pub fn begun_by<'a>(&'a self, typed: &'a str) -> impl Iterator<Item = (&'a str, &'a str)> {
        self.0
            .range::<str, _>((Bound::Included(typed), Bound::Unbounded))
            .take_while(move |(letters, _)| letters.starts_with(typed))
            .filter(move |(letters, _)| letters.len() > typed.len())
            .map(|(letters, text)| (letters.as_str(), text.as_str()))
    }

    /// Whether `text` is what a shortcut writes that `typed` begins or is.
    pub fn writes(&self, typed: &str, text: &str) -> bool {
        !typed.is_empty() && (self.get(typed) == Some(text) || self.begun_by(typed).any(|(_, t)| t == text))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_it_writes() {
        let s = Shortcuts::parse("bd\tবাংলাদেশ\r\naddr\t  বাড়ি ১২, রোড ৫  \nBd\tBangladesh 👨‍👩‍👧\n");
        assert_eq!(s.to_text(), "Bd\tBangladesh 👨‍👩‍👧\naddr\tবাড়ি ১২, রোড ৫\nbd\tবাংলাদেশ\n");
        assert_eq!(Shortcuts::parse(&s.to_text()).to_text(), s.to_text());
        assert_eq!(s.get("addr"), Some("বাড়ি ১২, রোড ৫"));
        assert_eq!(s.get("ADDR"), None);
        assert_eq!(Shortcuts::parse("").to_text(), "");
    }

    #[test]
    fn skips_what_is_no_shortcut() {
        let long = "ক".repeat(MAX_TEXT + 1);
        let lines = [
            "no tab",
            "\tno letters",
            "a1\tdigit",
            "a b\tspace",
            "ab^\tsign",
            "কখ\tbangla letters",
            "empty\t",
            "blank\t   ",
            "tabbed\tone\ttwo",
            "bell\ta\u{7}b",
            &format!("long\t{long}"),
            &format!("{}\ttoo many letters", "a".repeat(MAX_LETTERS + 1)),
            &format!("{}\tjust fits", "a".repeat(MAX_LETTERS)),
            &format!("fits\t{}", &long[3..]),
        ];
        let s = Shortcuts::parse(&lines.join("\n"));
        assert_eq!(s.0.keys().collect::<Vec<_>>(), [&"a".repeat(MAX_LETTERS), "fits"]);
    }

    #[test]
    fn the_later_line_counts_and_there_is_a_limit() {
        let mut lines: String = (0..MAX_SHORTCUTS + 50).map(|i| format!("{}\t{i}\n", letters(i))).collect();
        lines += &format!("{}\tchanged\n{}\tnew\n", letters(7), letters(MAX_SHORTCUTS + 60));
        let s = Shortcuts::parse(&lines);
        assert_eq!(s.0.len(), MAX_SHORTCUTS);
        assert_eq!(s.get(&letters(7)), Some("changed"));
        assert_eq!(s.get(&letters(MAX_SHORTCUTS - 1)), Some(&*(MAX_SHORTCUTS - 1).to_string()));
        assert_eq!(s.get(&letters(MAX_SHORTCUTS)), None);
        assert_eq!(s.get(&letters(MAX_SHORTCUTS + 60)), None);
    }

    /// Other letters for every number.
    fn letters(i: usize) -> String {
        i.to_string().bytes().map(|b| (b'a' + b - b'0') as char).collect()
    }

    #[test]
    fn finds_what_is_begun() {
        let s = Shortcuts::parse("ad\t1\naddr\t2\nadd\t3\nadx\t4\nae\t5\nAdd\t6\n");
        let begun = |typed| s.begun_by(typed).map(|(letters, _)| letters).collect::<Vec<_>>();
        assert_eq!(begun("ad"), ["add", "addr", "adx"]);
        assert_eq!(begun("add"), ["addr"]);
        assert_eq!(begun("addr"), [""; 0]);
        assert_eq!(begun("b"), [""; 0]);
        assert!(s.writes("ad", "1") && s.writes("ad", "2") && !s.writes("ad", "5") && !s.writes("", "1"));
    }
}
