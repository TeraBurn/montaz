// Runs in the editor window before the page. Its only job: turn files dropped onto the window into real paths,
// so big videos are referenced where they are and never copied through the browser.
const { contextBridge, webUtils } = require('electron');

contextBridge.exposeInMainWorld('montazNative', {
  desktop: true,
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
});
