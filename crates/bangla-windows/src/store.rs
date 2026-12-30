//! What survives a restart: settings, learned words and the user's text
//! shortcuts, as text files in the user's profile, and the entry that starts
//! the program with Windows.

use crate::keys::Shortcut;
use crate::package;
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::time::SystemTime;
use windows_sys::core::{w, PCWSTR};
use windows_sys::Win32::System::Registry::*;

const SETTINGS: &str = "settings.txt";
const LEARNED: &str = "learned.txt";
/// Written by the user, in an editor.
const SHORTCUTS: &str = "shortcuts.txt";
/// What a new file of shortcuts says. Notepad of Windows 10 needs the mark at
/// the start to read it as UTF-8 for certain.
const SHORTCUTS_GUIDE: &str = "\u{FEFF}\
# Text shortcuts for Bangla IME\r\n\
#\r\n\
# One on each line: a few English letters, then = and the text they write.\r\n\
# Type the letters while Bangla is on and press Space. Capitals count: Bd is\r\n\
# not bd. Save this file, and the shortcuts work a moment later.\r\n\
#\r\n\
# These two are examples. Take away the # to try them:\r\n\
#\r\n\
# bd = বাংলাদেশ\r\n\
# addr = বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা\r\n\
\r\n";
/// Far more than the engine keeps; a bigger file is not ours.
const MAX_FILE: u64 = 4 << 20;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Settings {
    pub bangla: bool,
    pub shortcut: Shortcut,
    pub learning: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { bangla: true, shortcut: Shortcut::CtrlSpace, learning: true }
    }
}

impl Settings {
    /// Anything missing or unreadable keeps its default.
    fn parse(text: &str) -> Settings {
        let mut s = Settings::default();
        for (key, value) in text.lines().filter_map(|l| l.split_once('=')) {
            match (key.trim(), value.trim()) {
                ("mode", "bangla") => s.bangla = true,
                ("mode", "english") => s.bangla = false,
                ("learning", "on") => s.learning = true,
                ("learning", "off") => s.learning = false,
                ("shortcut", name) => {
                    s.shortcut = Shortcut::ALL.into_iter().find(|k| k.name() == name).unwrap_or(s.shortcut);
                }
                _ => {}
            }
        }
        s
    }

    fn to_text(self) -> String {
        let mode = if self.bangla { "bangla" } else { "english" };
        let learning = if self.learning { "on" } else { "off" };
        format!("mode={mode}\nshortcut={}\nlearning={learning}\n", self.shortcut.name())
    }
}

#[derive(Clone)]
pub struct Store {
    folder: PathBuf,
}

impl Store {
    pub fn open() -> Store {
        let folder = match std::env::var_os("BANGLA_KEYBOARD_DATA") {
            Some(folder) if !folder.is_empty() => return Store { folder: folder.into() },
            _ => PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("BanglaKeyboard"),
        };
        match package::data_folder() {
            Some(own) => {
                let store = Store { folder: own };
                store.take_over(&Store { folder });
                store
            }
            None => Store { folder },
        }
    }

    /// Go on with what a downloaded copy of the program has saved, the first time.
    fn take_over(&self, other: &Store) {
        if self.read(SETTINGS).is_none() && self.read(LEARNED).is_none() {
            for name in [LEARNED, SETTINGS, SHORTCUTS] {
                if let Some(text) = other.read(name) {
                    let _ = self.write(name, &text);
                }
            }
        }
    }

    /// `None` on the first run.
    pub fn settings(&self) -> Option<Settings> {
        self.read(SETTINGS).map(|text| Settings::parse(&text))
    }

    pub fn learned(&self) -> String {
        self.read(LEARNED).unwrap_or_default()
    }

    pub fn save_settings(&self, settings: Settings) -> io::Result<()> {
        self.write(SETTINGS, &settings.to_text())
    }

    pub fn save_learned(&self, words: &str) -> io::Result<()> {
        self.write(LEARNED, words)
    }

    /// The user's text shortcuts, as the engine takes them.
    pub fn shortcuts(&self) -> String {
        self.read(SHORTCUTS).map(|text| shortcut_lines(&text)).unwrap_or_default()
    }

    /// Something that changes when the file of shortcuts does.
    pub fn shortcuts_stamp(&self) -> Option<(SystemTime, u64)> {
        let file = fs::metadata(self.folder.join(SHORTCUTS)).ok()?;
        Some((file.modified().ok()?, file.len()))
    }

    /// The file of shortcuts for the user to edit, begun if there is none.
    pub fn shortcuts_file(&self) -> io::Result<PathBuf> {
        let path = self.folder.join(SHORTCUTS);
        if !path.exists() {
            self.write(SHORTCUTS, SHORTCUTS_GUIDE)?;
        }
        Ok(path)
    }

    fn read(&self, name: &str) -> Option<String> {
        let mut bytes = Vec::new();
        File::open(self.folder.join(name)).ok()?.take(MAX_FILE).read_to_end(&mut bytes).ok()?;
        Some(decode(&bytes))
    }

    /// Replace the file in one step: a crash leaves the old one or the new one.
    fn write(&self, name: &str, text: &str) -> io::Result<()> {
        fs::create_dir_all(&self.folder)?;
        let new = self.folder.join(format!("{name}.new"));
        let mut file = File::create(&new)?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(new, self.folder.join(name))
    }
}

/// Our own files are UTF-8. One that the user saved may be what Notepad calls
/// UTF-16, and it then begins with a mark that says so, as UTF-8 may.
fn decode(bytes: &[u8]) -> String {
    let units = |read: fn([u8; 2]) -> u16| bytes[2..].as_chunks().0.iter().map(|&pair| read(pair)).collect();
    let utf16: Option<Vec<u16>> = match bytes {
        [0xFF, 0xFE, ..] => Some(units(u16::from_le_bytes)),
        [0xFE, 0xFF, ..] => Some(units(u16::from_be_bytes)),
        _ => None,
    };
    match utf16 {
        Some(units) => String::from_utf16_lossy(&units),
        None => String::from_utf8_lossy(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes)).into_owned(),
    }
}

/// The shortcuts of a file written by hand, for the engine: the letters, then a
/// tab or `=`, then the text. Lines that begin with `#` are notes. The engine
/// drops what is no shortcut after all.
fn shortcut_lines(text: &str) -> String {
    let mut lines = String::new();
    for line in text.lines().map(str::trim).filter(|line| !line.starts_with('#')) {
        if let Some((letters, text)) = line.split_once('\t').or_else(|| line.split_once('=')) {
            lines += &format!("{}\t{}\n", letters.trim(), text.trim());
        }
    }
    lines
}

const RUN: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Run");
const RUN_NAME: PCWSTR = w!("BanglaKeyboard");
/// Tells a start with Windows from a start by the user.
pub const AT_STARTUP: &str = "--startup";

fn run_command(exe: &Path) -> Vec<u16> {
    let command = [OsStr::new("\""), exe.as_os_str(), OsStr::new("\" "), OsStr::new(AT_STARTUP)];
    command.iter().flat_map(|part| part.encode_wide()).chain([0]).collect()
}

/// Whether Windows starts this very file: the exe may have been moved.
pub fn starts_with_windows(root: HKEY, exe: &Path) -> bool {
    let mut value = [0u16; 1024];
    let mut size = size_of_val(&value) as u32;
    let found = unsafe {
        RegGetValueW(root, RUN, RUN_NAME, RRF_RT_REG_SZ, null_mut(), value.as_mut_ptr().cast(), &mut size) == 0
    };
    found && value[..size as usize / 2] == run_command(exe)
}

pub fn start_with_windows(root: HKEY, exe: &Path, on: bool) -> io::Result<()> {
    let result = unsafe {
        if on {
            let command = run_command(exe);
            RegSetKeyValueW(root, RUN, RUN_NAME, REG_SZ, command.as_ptr().cast(), 2 * command.len() as u32)
        } else {
            let mut key = null_mut();
            match RegOpenKeyExW(root, RUN, 0, KEY_SET_VALUE, &mut key) {
                0 => {
                    let result = RegDeleteValueW(key, RUN_NAME);
                    RegCloseKey(key);
                    result
                }
                error => error,
            }
        }
    };
    if result == 0 {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(result as i32))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(name: &str) -> Store {
        let folder = std::env::temp_dir().join(format!("bangla-keyboard-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        Store { folder }
    }

    #[test]
    fn settings_round_trip() {
        for shortcut in Shortcut::ALL {
            let s = Settings { bangla: false, shortcut, learning: false };
            assert_eq!(Settings::parse(&s.to_text()), s);
        }
    }

    #[test]
    fn damaged_settings_fall_back() {
        assert_eq!(Settings::parse("\0\u{FFFD}=\nmode=klingon\nshortcut=\n===\n"), Settings::default());
        assert!(!Settings::parse("garbage\r\nmode = english\r\n").bangla);
    }

    #[test]
    fn files_are_replaced_whole() {
        let s = store("files");
        assert_eq!(s.settings(), None);
        assert_eq!(s.learned(), "");
        s.save_learned("one, rather long").unwrap();
        s.save_learned("two").unwrap();
        assert_eq!(s.learned(), "two");
        assert_eq!(fs::read_dir(&s.folder).unwrap().count(), 1);
        fs::write(s.folder.join(LEARNED), [0xFF, 0xFE, 0, b'\n']).unwrap();
        assert!(!s.learned().is_empty());
        fs::remove_dir_all(&s.folder).unwrap();
    }

    #[test]
    fn shortcuts_are_read_as_written_by_hand() {
        let written = "# notes = nothing\r\n\r\nbd = বাংলাদেশ\r\n  addr\t বাড়ি ১২, রোড ৫ \r\nsum=1 + 1 = 2\r\n\
                       eq\ta = b\r\nno separator\r\n = no letters\r\ntwo words = x\r\n#bd = hidden\r\n";
        let lines = shortcut_lines(written);
        assert_eq!(lines, "bd\tবাংলাদেশ\naddr\tবাড়ি ১২, রোড ৫\nsum\t1 + 1 = 2\neq\ta = b\n\tno letters\ntwo words\tx\n");
        // The engine has the last word.
        let mut engine = bangla_core::Engine::new(crate::MODEL).unwrap();
        engine.set_shortcuts(&lines);
        assert_eq!(engine.shortcuts(), "addr\tবাড়ি ১২, রোড ৫\nbd\tবাংলাদেশ\neq\ta = b\nsum\t1 + 1 = 2\n");
        // The guide is all notes, and in it are examples that work.
        assert_eq!(shortcut_lines(SHORTCUTS_GUIDE), "");
        engine.set_shortcuts(&shortcut_lines(&SHORTCUTS_GUIDE.replace("# bd", "bd").replace("# addr", "addr")));
        assert_eq!(engine.shortcuts().lines().count(), 2);
    }

    #[test]
    fn reads_what_notepad_saves() {
        let text = "bd = বাংলাদেশ 😀\r\n";
        let utf16 = |to: fn(u16) -> [u8; 2], mark: [u8; 2]| {
            [mark.to_vec(), text.encode_utf16().flat_map(to).collect()].concat()
        };
        assert_eq!(decode(text.as_bytes()), text);
        assert_eq!(decode(&[b"\xEF\xBB\xBF", text.as_bytes()].concat()), text);
        assert_eq!(decode(&utf16(u16::to_le_bytes, [0xFF, 0xFE])), text);
        assert_eq!(decode(&utf16(u16::to_be_bytes, [0xFE, 0xFF])), text);
        assert_eq!(decode(b""), "");
        assert_eq!(decode(&[0xFF, 0xFE, b'a']), "");
        assert_eq!(decode(&[0xFF]), "\u{FFFD}");
    }

    #[test]
    fn the_file_of_shortcuts_is_begun_once_and_followed() {
        let s = store("shortcuts");
        assert_eq!((s.shortcuts(), s.shortcuts_stamp()), (String::new(), None));
        let path = s.shortcuts_file().unwrap();
        assert_eq!(fs::read(&path).unwrap(), SHORTCUTS_GUIDE.as_bytes());
        assert_eq!(s.shortcuts(), "");
        let begun = s.shortcuts_stamp();
        assert!(begun.is_some());
        fs::write(&path, format!("{SHORTCUTS_GUIDE}bd = বাংলাদেশ\r\n")).unwrap();
        assert_eq!(s.shortcuts_file().unwrap(), path);
        assert_eq!(s.shortcuts(), "bd\tবাংলাদেশ\n");
        assert_ne!(s.shortcuts_stamp(), begun);
        fs::remove_dir_all(&s.folder).unwrap();
    }

    #[test]
    fn a_new_installation_takes_over_once() {
        let (old, new) = (store("downloaded"), store("installed"));
        new.take_over(&old);
        assert_eq!(new.settings(), None);
        old.save_learned("words").unwrap();
        old.save_settings(Settings { learning: false, ..Default::default() }).unwrap();
        fs::write(old.folder.join(SHORTCUTS), "bd = বাংলাদেশ").unwrap();
        new.take_over(&old);
        assert_eq!((new.learned().as_str(), new.settings().unwrap().learning), ("words", false));
        assert_eq!(new.shortcuts(), "bd\tবাংলাদেশ\n");
        old.save_learned("other words").unwrap();
        new.take_over(&old);
        assert_eq!(new.learned(), "words");
        for store in [old, new] {
            fs::remove_dir_all(&store.folder).unwrap();
        }
    }

    /// In a private registry file, not the user's registry.
    #[test]
    fn start_entry() {
        let s = store("registry");
        fs::create_dir_all(&s.folder).unwrap();
        let hive: Vec<u16> = s.folder.join("hive").as_os_str().encode_wide().chain([0]).collect();
        let mut root = null_mut();
        assert_eq!(unsafe { RegLoadAppKeyW(hive.as_ptr(), &mut root, KEY_ALL_ACCESS, 0, 0) }, 0);
        let exe = Path::new(r"C:\My Tools\BanglaKeyboard.exe");
        assert!(!starts_with_windows(root, exe));
        start_with_windows(root, exe, true).unwrap();
        assert!(starts_with_windows(root, exe));
        assert!(!starts_with_windows(root, Path::new(r"D:\BanglaKeyboard.exe")));
        start_with_windows(root, exe, false).unwrap();
        assert!(!starts_with_windows(root, exe));
        unsafe { RegCloseKey(root) };
        let _ = fs::remove_dir_all(&s.folder);
    }
}
