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
  syncNimraTo_('https://nimraproperties.vercel.app/api/workbooks', productionWorkbookIds_(), 'production');
}
function productionWorkbookIds_() {
  return ['1I5DdIwMnA_PlAoCb9msJSdD-Wg1cmCKAYh88HRSxJh4','1umds6GxfM2JCCiHzDXx4glwA7J-AnQj5g1IF2-SHRGM'];
}
function syncNimraStaging() {
  const settings = PropertiesService.getScriptProperties();
  const url = settings.getProperty('NIMRA_STAGING_EXPORT_URL') || '';
  const ids = [settings.getProperty('NIMRA_STAGING_OWNER_BOOK_ID'), settings.getProperty('NIMRA_STAGING_SEEKER_BOOK_ID')];
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.app\/api\/workbooks$/.test(url) ||
      url === 'https://nimraproperties.vercel.app/api/workbooks' ||
      !ids.every(id => id && !productionWorkbookIds_().includes(id)) || ids[0] === ids[1]) {
    throw Error('Configure an isolated export URL and two separate staging workbooks');
  }
  syncNimraTo_(url, ids, 'staging');
}
function syncNimraTo_(url, ids, environment) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  let stage='connect';
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post', followRedirects: false, muteHttpExceptions: true,
      headers: {Authorization: 'Bearer ' + ScriptApp.getIdentityToken()}
    });
    stage = 'HTTP '+response.getResponseCode();
    if (response.getResponseCode() !== 200) throw Error('Export unavailable');
    const data = JSON.parse(response.getContentText());
    const owner = environment === 'staging'
      ? PropertiesService.getScriptProperties().getProperty('NIMRA_STAGING_WORKBOOK_OWNER')
      : 'azarshaikh48@gmail.com';
    const headers = response.getHeaders();
    const environmentHeader = Object.keys(headers).find(name => name.toLowerCase() === 'x-nimra-workbook-environment');
    if (environment === 'staging' && (!environmentHeader || headers[environmentHeader] !== 'staging')) {
      throw Error('Export did not identify itself as staging');
    }
    const books = ids.map((id,i) => {
      stage='open '+i;
      const book = SpreadsheetApp.openById(id);
      stage='permission '+i;
      if (!owner || book.getOwner().getEmail() !== owner || book.getEditors().some(u=>u.getEmail() !== owner) || book.getViewers().some(u=>u.getEmail() !== owner)) throw Error('Check workbook privacy');
      return book;
    });
    books.forEach((book,i) => {
      stage='write '+i;
      Object.entries(data[i]).forEach(([name,rows]) => {
        stage='write '+i+' '+name;
        if (name.startsWith('Concierge ')) upsertConcierge_(book,name,rows);
        else mirror_(book,name,rows);
      });
      stage='write '+i+' Sync';
      mirror_(book,'Sync',[['latest_success'],[new Date().toISOString()]]);
    });
    SpreadsheetApp.flush();
  } catch (error) {
    const safeReasons=['Occupied sheet','Confirm concierge header changes','Duplicate stable record ID','Check workbook privacy','Export unavailable','Missing stable ID for service export'];
    const detail=safeReasons.includes(error && error.message) ? ': '+error.message : '';
    throw Error(stage+' Nimra sync failed'+detail+'. Check authorization and workbook access. Scheduled sync retries every 15 minutes.');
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


function upsertConcierge_(book,name,rows) {
  const [header,...records] = rows;
  const tab = 'Nimra - ' + name;
  const sheet = book.getSheetByName(tab) || book.insertSheet(tab);
  const height = sheet.getLastRow();
  const width = header.length;
  if (!width || header[0] !== 'id') throw Error('Missing stable ID for service export');
  if (height) {
    if (sheet.getRange('A1').getNote() !== 'Nimra managed') throw Error('Occupied sheet');
    const current = sheet.getRange(1,1,1,width).getValues()[0];
    if (JSON.stringify(current) !== JSON.stringify(header)) {
      // Allow only the reviewed additive Concierge Deals upgrade. Insert the
      // extra columns after the original header, preserving historical rows,
      // existing user columns, formulas and notes to the right.
      const oldDeals=["id","reference","requirement_id","property_id","property_reference","transaction_kind","final_value_paise","owner_fee_paise","seeker_fee_paise","status","created_at","updated_at"];
      const newDeals=["id","reference","requirement_id","property_id","property_reference","transaction_kind","final_value_paise","owner_fee_paise","seeker_fee_paise","status","created_at","updated_at","brokerage_stage","token_confirmed_at","post_closure_cancelled_at","brokerage_policy_version","cancellation_responsibility","owner_gross_received_paise","seeker_gross_received_paise","owner_refund_paid_paise","seeker_refund_paid_paise","owner_net_received_paise","seeker_net_received_paise"];
      if (name !== 'Concierge Deals' || JSON.stringify(header) !== JSON.stringify(newDeals) || JSON.stringify(current.slice(0,oldDeals.length)) !== JSON.stringify(oldDeals)) throw Error('Confirm concierge header changes');
      // If an earlier attempt prepared part of the new header, fail closed
      // instead of inserting again or overwriting any managed columns.
      if (current.slice(oldDeals.length).some((cell,i)=>cell === newDeals[oldDeals.length+i])) throw Error('Confirm concierge header changes');
      sheet.insertColumnsAfter(oldDeals.length, newDeals.length-oldDeals.length);
      sheet.getRange(1,oldDeals.length+1,1,newDeals.length-oldDeals.length).setValues([newDeals.slice(oldDeals.length)]).setBackground('#12382b').setFontColor('#ffffff');
    }
  } else {
    sheet.getRange(1,1,1,width).setValues([header]);
    sheet.getRange('A1').setNote('Nimra managed');
    sheet.setFrozenRows(1);
    sheet.getRange(1,1,1,width).setBackground('#12382b').setFontColor('#ffffff');
  }
  const snapshot = height > 1 ? sheet.getRange(2,1,height-1,width).getValues() : [];
  const positions = new Map();
  snapshot.forEach((row,index) => {
    if (!row[0]) return;
    if (positions.has(row[0])) throw Error('Duplicate stable record ID');
    positions.set(row[0],index);
  });
  // Update only exported columns, preserving worksheet formulas to the right.
  records.forEach(record => {
    const safe=record.map(value => typeof value === 'string' && /^[\s]*[=+@'-]/.test(value)
      ? "'" + value : value == null ? '' : value);
    const previous=positions.get(record[0]);
    if (previous == null) {
      positions.set(record[0],snapshot.length);
      snapshot.push(safe);
    } else {
      snapshot[previous]=safe;
    }
  });
  if (snapshot.length+1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),snapshot.length+1-sheet.getMaxRows());
  if (snapshot.length) sheet.getRange(2,1,snapshot.length,width).setValues(snapshot);
}
