function authorizeNimra() {
  const token = ScriptApp.getIdentityToken();
  const claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  if (claims.email !== 'azarshaikh48@gmail.com') throw Error('Switch to the workbook owner');
  console.log('Public client ID: ' + claims.aud);
}
function startNimraSync() {
  syncNimra();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'syncNimra'))
    ScriptApp.newTrigger('syncNimra').timeBased().everyMinutes(15).create();
}
function syncNimra() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  let stage='connect';
  try {
    const response = UrlFetchApp.fetch('https://nimraproperties.vercel.app/api/workbooks', {
      method: 'post', followRedirects: false, muteHttpExceptions: true,
      headers: {Authorization: 'Bearer ' + ScriptApp.getIdentityToken()}
    });
    stage = 'HTTP '+response.getResponseCode();
    if (response.getResponseCode() !== 200) throw Error('Export unavailable');
    const data = JSON.parse(response.getContentText());
    const ids = ['1I5DdIwMnA_PlAoCb9msJSdD-Wg1cmCKAYh88HRSxJh4','1umds6GxfM2JCCiHzDXx4glwA7J-AnQj5g1IF2-SHRGM'];
    ids.forEach((id,i) => {
      stage='open '+i;
      const book = SpreadsheetApp.openById(id);
      stage='permission '+i;
      if (book.getOwner().getEmail() !== 'azarshaikh48@gmail.com' || book.getEditors().some(u=>u.getEmail() !== book.getOwner().getEmail()) || book.getViewers().some(u=>u.getEmail() !== book.getOwner().getEmail())) throw Error('Check workbook privacy');
      stage='write '+i;
      Object.entries(data[i]).forEach(([name,rows]) => mirror_(book,name,rows));
      mirror_(book,'Sync',[['latest_success'],[new Date().toISOString()]]);
    });
    SpreadsheetApp.flush();
  } catch (_) {
    throw Error(stage+' Nimra sync failed. Check authorization and workbook access. Scheduled sync retries every 15 minutes.');
  } finally { lock.releaseLock(); }
}
function mirror_(book,name,rows) {
  const tab = 'Nimra - ' + name;
  const sheet = book.getSheetByName(tab) || book.insertSheet(tab);
  const height = sheet.getLastRow();
  if (height && sheet.getRange('A1').getNote() !== 'Nimra managed') throw Error('Occupied sheet');
  if (rows.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),rows.length-sheet.getMaxRows());
  sheet.getRange('A1').setNote('Nimra managed');
  sheet.getRange(1,1,rows.length,rows[0].length).setValues(rows.map(row => row.map(v =>
    typeof v === 'string' && /^[\s]*[=+@'-]/.test(v) ? "'" + v : v == null ? '' : v)));
  if (height > rows.length) sheet.getRange(rows.length+1,1,height-rows.length,rows[0].length).clearContent();
  sheet.setFrozenRows(1);
  sheet.getRange(1,1,1,rows[0].length).setBackground('#12382b').setFontColor('#ffffff');
}
