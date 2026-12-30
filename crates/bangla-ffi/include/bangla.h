/*
 * bangla: phonetic Bangla input. Roman letters in, Bangla words out.
 * Guide: https://github.com/ohidurbappy/bangla-keyboard/blob/master/docs/api.md
 *
 * - Text is UTF-8 and ends with a zero byte. A null string reads as empty.
 * - A returned `char *` is yours: release it with bangla_string_free(), not
 *   free(). It is null only if the engine passed in was null.
 * - An engine may be used from several threads at once.
 */
#ifndef BANGLA_H
#define BANGLA_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct BanglaEngine BanglaEngine;

/* The version of the library, such as "1.0.0". Do not free it. */
const char *bangla_version(void);

/* Start an engine. This takes some milliseconds and about 30 MB of memory: make
 * one and keep it. Null on failure. */
BanglaEngine *bangla_new(void);
void bangla_free(BanglaEngine *engine);
void bangla_string_free(char *string);

/* Convert whole text, taking the best word every time. */
char *bangla_convert(const BanglaEngine *engine, const char *text);

/* Candidates for one roman word, best first, at most `max`, one per line. The
 * first byte of a line is the kind, the rest is the word:
 *   m  matches what was typed
 *   c  starts with what was typed (never the first line)
 *   l  spelled exactly as the fixed scheme says
 *   s  the text of a shortcut (see bangla_set_shortcuts), which need not be a
 *      word; other kinds may be added, so take an unknown one for a word
 * `before` is the text to the left of the word. It decides close calls. */
char *bangla_suggest(const BanglaEngine *engine, const char *before, const char *typed, size_t max);

/* Likely next words after `before`, one per line. May be empty. */
char *bangla_predict(const BanglaEngine *engine, const char *before, size_t max);

/* Remember that the user chose `word` for `typed` after `before`. */
void bangla_learn(BanglaEngine *engine, const char *before, const char *typed, const char *word);
void bangla_forget(BanglaEngine *engine, const char *word);

/* What has been learned, as text to store; importing replaces it, and an empty
 * string clears it. */
char *bangla_export_learned(const BanglaEngine *engine);
void bangla_import_learned(BanglaEngine *engine, const char *data);

/* Shortcuts of the user's own, such as "addr" for an address. Setting replaces
 * them all: one per line, the letters (1 to 20 of A-Z and a-z, and capitals
 * count), a tab, and the text they write (one line of up to 500 characters).
 * Other lines are skipped. When exactly these letters are typed, the text is
 * the first line of bangla_suggest; bangla_convert does not use them.
 * bangla_shortcuts returns what was taken, in the same form. They are apart
 * from what has been learned: store them yourself. */
void bangla_set_shortcuts(BanglaEngine *engine, const char *lines);
char *bangla_shortcuts(const BanglaEngine *engine);

/* One word by the fixed scheme alone, without dictionary or context. */
char *bangla_transliterate(const char *typed);

/* What a digit or punctuation key writes, as code points; `previous` is the
 * character before the caret, or 0. */
uint32_t bangla_punctuation(uint32_t previous, uint32_t c);

#ifdef __cplusplus
}
#endif

#endif
