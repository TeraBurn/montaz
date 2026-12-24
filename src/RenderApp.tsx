// The page the exporter loads in an offscreen window: just the Stage at full size, driven frame by frame.
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, renderProjectId } from './api';
import { Stage, layoutBoxes, lookAhead, settle } from './Stage';
import type { Project } from './types';

export function RenderApp() {
  const [project, setProject] = useState<Project | null>(null);
  const [time, setTime] = useState(0);
  const [seq, setSeq] = useState(0);

  useEffect(() => {
    document.body.classList.add('render');
    api.loadProject(renderProjectId).then(({ project }) => {
      setProject(project);
      (window as any).__montaz = {
        ready: true,
        // Order matters. First the timeline moves and everything is drawn; only then does the counter strip change.
        // A captured picture that shows the new counter is therefore guaranteed to contain the finished frame.
        // `next` is the moment asked for after this one: its pictures are fetched meanwhile.
        seek: async (t: number, n = 0, next: number | null = null) => {
          flushSync(() => setTime(t));
          await settle();
          flushSync(() => setSeq(n));
          if (next != null) lookAhead(project, next);
          return true;
        },
        layout: () => layoutBoxes(),
      };
    });
  }, []);

  if (!project) return null;
  // The strip under the stage carries the frame counter as a colour; the exporter checks it and crops it off.
  return (
    <>
      <Stage project={project} time={time} playing={false} render />
      <div style={{ width: project.width, height: 4, background: `rgb(${(seq % 8) * 32 + 16}, ${((seq >> 3) % 8) * 32 + 16}, 77)` }} />
    </>
  );
}
