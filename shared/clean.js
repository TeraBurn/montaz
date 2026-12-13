// The ways Montaz can take background noise out of a sound (core/audioclean.mjs does the work).
// Shared by the app (buttons) and the MCP server (clean_audio).
export const CLEAN_PRESETS = [
  { id: 'original', label: 'Original', hint: 'The sound as it was recorded.' },
  { id: 'voice', label: 'Clean voice', hint: 'Light, for most recordings: low rumble, clicks and a soft steady hiss.' },
  { id: 'hiss', label: 'Hiss & fan', hint: 'Steady noise: hiss, fan, air conditioner, fridge, computer.' },
  { id: 'hum', label: 'Mains hum', hint: 'The 50/60 Hz buzz of a cable, an amplifier or a lamp.' },
  { id: 'crackle', label: 'Crackle & clicks', hint: 'Clicks, crackle and mouth noises.' },
  { id: 'rumble', label: 'Wind & rumble', hint: 'Low noise: wind on the microphone, traffic, knocks on the table.' },
  { id: 'strong', label: 'Strong', hint: 'All of the above, harder. Listen afterwards: too much can make a voice sound watery.' },
  { id: 'isolate', label: 'Voice only (ElevenLabs)', hint: 'Keeps only the voice: takes out music, people, street and echo. Uses about 1,000 ElevenLabs credits a minute of sound.' },
];

export const CLEAN_IDS = CLEAN_PRESETS.map((p) => p.id);
