# Third-party notices

Montaz itself is released under the [MIT licence](LICENSE). It uses other software that keeps its own licence:

- **FFmpeg** (https://ffmpeg.org) runs as a separate program. The copy that npm installs through the `ffmpeg-static` package is a GPL build; FFmpeg is licensed under its own terms, not under the MIT licence of Montaz.
- **lottie-web** (https://github.com/airbnb/lottie-web), MIT licence, Copyright (c) 2015 Bodymovin: its light player is built into Montaz to draw Lottie animations.
- **whisper.cpp** (https://github.com/ggml-org/whisper.cpp, MIT licence) and OpenAI's **Whisper** model (MIT licence) are not part of Montaz: they are downloaded from their official pages the first time you transcribe on the computer, and keep their own licences.
- **Electron** and the npm packages listed in `package.json` keep their own licences, which you can read in each package.
- The icons of the ready graphics (`shared/icon-data.js`) are from the line style of **Kubai Icons** 0.39.1 (https://www.npmjs.com/package/kubai-icons-static), MIT licence, Copyright (c) 2026 Kubai087 and the Kubai Icons contributors. Some of its line icons contain material of **Lucide** (https://lucide.dev), ISC licence, Copyright (c) 2026 Lucide Icons and Contributors, and of **Feather** (https://feathericons.com), MIT licence, Copyright (c) 2013-present Cole Bemis. The licence texts are below.
- The Mediterranean map is drawn from [Natural Earth](https://www.naturalearthdata.com/) data (public domain).

The idea of a catalogue of ready pieces whose words and colours are filled in owes something to [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0). No code or design of it is in Montaz.

## MIT licence (Kubai Icons, Feather)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## ISC licence (Lucide)

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
