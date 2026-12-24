---
name: ad
description: "Makes an advert with Montaz, the video editor on this computer. A product, a shop or an offer in 15–30 seconds. For whoever asks for one, in any language (Greek: Διαφήμιση)."
argument-hint: "[folder with the footage] [what you want in it]"
---

<!-- Made by Montaz: it writes this file anew, so changes here are lost. -->

They want an advert, made with Montaz. What they wrote with the command (nothing, when it is empty):

$ARGUMENTS

1. Call the Montaz tool `start_video` (`mcp__montaz__start_video`) with `kind: "ad"` and, as `footage`, the folders or files they named (absolute paths; what they wrote after a path is their wish). It answers with how such a video is made, what this person likes, how strong their computer is and what is in the folder.
2. Follow that answer. Do not ask them to explain what such a video needs: ask only what the answer leaves open, once, everything together, with your suggestion for each, in their language.
3. No folder named? Ask for it in one line. They may also mean a project that is there (`list_projects`).
4. No Montaz tools here? Then Montaz is not connected: tell them to open Montaz, press "Connect AI" (Greek: «Σύνδεση με AI») and follow what it says. Do not edit the video with anything else.
