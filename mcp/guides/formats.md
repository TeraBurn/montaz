# Other formats and project files

- Landscape to vertical and back: `duplicate_project` first, then `update_project {format: "9:16"}`. Video clips with `fit: "cover"` crop anew by themselves: look with render_frames and shift `x` where the subject is off-centre. Larger captions; text in the safe middle (clear of the top 10 % and the bottom 18 %). check_video tells what runs out of the frame.
- To back up or send a project: `save_project_file {output: "…/Name.montaz"}` (with the media by default). To open one: `open_project_file`; it always becomes a new project.
- Greek capitals drop their accents: the `uppercase` style does it; do not type capitals by hand.
- At most two type families in a film.
