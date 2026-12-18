# Third-party notices

Montaz itself is released under the [MIT licence](LICENSE). It uses other software that keeps its own licence:

- **FFmpeg** (https://ffmpeg.org) runs as a separate program. The copy that npm installs through the `ffmpeg-static` package is a GPL build; FFmpeg is licensed under its own terms, not under the MIT licence of Montaz.
- **lottie-web** (https://github.com/airbnb/lottie-web), MIT licence, Copyright (c) 2015 Bodymovin: its light player is built into Montaz to draw Lottie animations.
- **whisper.cpp** (https://github.com/ggml-org/whisper.cpp, MIT licence) and OpenAI's **Whisper** model (MIT licence) are not part of Montaz: they are downloaded from their official pages the first time you transcribe on the computer, and keep their own licences.
- **Electron** and the npm packages listed in `package.json` keep their own licences, which you can read in each package.
- The Mediterranean map is drawn from [Natural Earth](https://www.naturalearthdata.com/) data (public domain).
