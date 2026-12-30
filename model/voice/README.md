# Voice typing

What the web app downloads when somebody uses voice typing for the first time. None of it is ours, and none of it has
been changed.

| | |
|---|---|
| `bn.tzf.gz` | the Bangla speech model |
| `tinyasr.wasm`, `tinyasr-relaxed.wasm` | the program that runs it; the second is faster, for browsers with relaxed SIMD |
| `silero_vad.onnx.gz` | tells speech from silence |

They come from [tinyasr](https://github.com/dkaraush/tinyasr), commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`
(`models/` and `web/`), under the Apache License 2.0 in [`LICENSE`](LICENSE). Its models were trained mainly on
[YODAS v3](https://huggingface.co/datasets/espnet/yodas3) by ESPnet
([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)). The voice detector is
[Silero VAD](https://github.com/snakers4/silero-vad), under the licence below.

To take a newer version, replace the files, and the sizes and hashes in `web/speech.js`; `node --test "tests/js/*.test.mjs"`
says what they should be. The app keeps the files by hash, so everybody gets the new ones once.

By the authors' count the model gets 10 to 14 words in 100 wrong, depending on the test. It writes no commas.

## Licence of Silero VAD

MIT License

Copyright (c) 2020-present Silero Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
