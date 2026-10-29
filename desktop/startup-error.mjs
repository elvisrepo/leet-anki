import { app, dialog, shell } from 'electron';
app.setName('LeetAnki');
await app.whenReady();
const result = await dialog.showMessageBox({ type: 'error', title: 'LeetAnki could not start',
  message: 'The local workspace could not start.',
  detail: 'Check the log for details. If a production build is missing, run npm run desktop:build in the project folder. PostgreSQL must also be running.',
  buttons: ['Close', 'Open log', 'Retry'], defaultId: 2, cancelId: 0 });
if (result.response === 1 && process.env.LEETANKI_DESKTOP_LOG) await shell.openPath(process.env.LEETANKI_DESKTOP_LOG);
app.exit(result.response === 2 ? 10 : 1);
