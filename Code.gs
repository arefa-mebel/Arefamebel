/**
 * BACKEND GOOGLE APPS SCRIPT - SISTEM AREFA MEBEL (AUTO-SYNC)
 * Otomatis membuat sheet terstruktur dan menyimpan state aplikasi di Google Drive/Sheets.
 */

const SHEET_STATE = "System_State_JSON";
const SHEET_LOGS = "Log_Transaksi_Ringkas";
const SHEET_AUDIT = "Log_Sinkronisasi";

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_STATE);
  const rawJson = sheet.getRange("A2").getValue();

  if (!rawJson) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: "empty", message: "Belum ada data tersimpan" })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(
    JSON.stringify({ status: "ok", payload: JSON.parse(rawJson) })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (body.action === "SYNC_STATE" && body.payload) {
      const stateSheet = getOrCreateSheet(ss, SHEET_STATE);
      const existingRaw = stateSheet.getRange("A2").getValue();

      // Cegah data lama menimpa data yang lebih baru jika terjadi multi-perangkat
      if (existingRaw) {
        try {
          const existingObj = JSON.parse(existingRaw);
          if (
            existingObj._lastModified &&
            body.payload._lastModified &&
            existingObj._lastModified > body.payload._lastModified
          ) {
            return ContentService.createTextOutput(
              JSON.stringify({ status: "newer_on_server", payload: existingObj })
            ).setMimeType(ContentService.MimeType.JSON);
          }
        } catch (parseErr) {}
      }

      // 1. Simpan snapshot JSON penuh
      stateSheet.getRange("A1:C1").setValues([["Payload_JSON", "Last_Updated", "Last_Action"]]);
      stateSheet.getRange("A2:C2").setValues([[
        JSON.stringify(body.payload),
        new Date(),
        body.payload._lastAction || "Auto-Sync"
      ]]);

      // 2. Catat riwayat sinkronisasi tindakan
      const auditSheet = getOrCreateSheet(ss, SHEET_AUDIT);
      if (auditSheet.getLastRow() === 0) {
        auditSheet.appendRow(["Waktu_Server", "Tindakan", "Timestamp_Client"]);
      }
      auditSheet.appendRow([
        new Date(),
        body.payload._lastAction || "Perubahan Data",
        body.payload._lastModified || ""
      ]);

      // 3. Ekspor ringkasan transaksi ke tabel Google Sheets yang mudah dibaca manusia
      const txSheet = getOrCreateSheet(ss, SHEET_LOGS);
      txSheet.clear();
      txSheet.appendRow(["ID", "Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal"]);
      const txs = body.payload.transactions || [];
      txs.forEach(function (t) {
        txSheet.appendRow([t.id, t.date, t.type, t.category, t.note, t.amount]);
      });
    }

    return ContentService.createTextOutput(
      JSON.stringify({ status: "ok", syncedAt: new Date().toISOString() })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: "error", message: err.toString() })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}
