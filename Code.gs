// ============================================================================
// GOOGLE APPS SCRIPT BACKEND - AREFA MEBEL (Code.gs)
// Deploy sebagai Web App -> Execute as: Me | Who has access: Anyone
// ============================================================================

const SHEETS_SCHEMA = {
  Settings: ["key", "value", "updatedAt"],
  Users: ["id", "username", "password", "name", "role", "phone", "permissions", "avatar", "banner", "updatedAt"],
  Products: ["id", "name", "category", "price", "costPrice", "buyPrice", "sellPrice", "stock", "minStock", "unit", "laborType", "laborRate", "description", "image", "updatedAt"],
  Transactions: ["id", "invoiceNo", "date", "type", "txType", "productId", "productName", "category", "qty", "omzet", "modalTotal", "laborType", "laborRate", "laborDays", "laborLabel", "laborTotal", "profit", "dp", "description", "itemsJson", "amount", "paidAmount", "paymentMethod", "status", "customerName", "customerPhone", "createdBy", "updatedAt"],
  Debts: ["id", "invoiceNo", "type", "personName", "phone", "description", "totalAmount", "paidAmount", "remainingAmount", "dueDate", "status", "updatedAt"],
  Brilink: ["id", "date", "txType", "customerName", "targetAccount", "amount", "adminFee", "sourceWallet", "notes", "createdBy", "updatedAt"],
  Attendance: ["id", "date", "employeeId", "employeeName", "role", "status", "dailyWage", "earnedWage", "paid", "updatedAt"],
  Employees: ["id", "name", "role", "phone", "dailyWage", "joinDate", "photo", "status", "updatedAt"],
  RoutineCategories: ["id", "name", "type", "defaultAmount", "updatedAt"],
  News: ["id", "title", "content", "date", "image", "author", "updatedAt"],
  Customers: ["id", "name", "phone", "address", "totalOrders", "totalSpent", "lastOrderDate", "updatedAt"],
  Messages: ["id", "senderId", "senderName", "senderRole", "receiverId", "receiverName", "text", "timestamp", "read"],
  Budgets: ["id", "month", "category", "allocated", "notes", "updatedAt"]
};

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  const headers = SHEETS_SCHEMA[name] || ["id", "data", "updatedAt"];
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#f3f4f6");
    sheet.setFrozenRows(1);
  } else {
    // Pastikan kolom baru otomatis ditambahkan jika sheet lama sudah ada
    const lastCol = Math.max(1, sheet.getLastColumn());
    const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const missing = headers.filter(h => existingHeaders.indexOf(h) === -1);
    if (missing.length > 0) {
      const startCol = existingHeaders[0] === "" ? 1 : lastCol + 1;
      sheet.getRange(1, startCol, 1, missing.length).setValues([missing]).setFontWeight("bold").setBackground("#f3f4f6");
    }
  }
  return sheet;
}

function initAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS_SCHEMA).forEach(name => getOrCreateSheet(ss, name));
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    initAllSheets();
    const action = (e && e.parameter && e.parameter.action) || "syncAll";

    if (action === "ping") {
      return jsonResponse({ status: "ok", message: "Arefa Mebel API Active", timestamp: new Date().toISOString() });
    }

    const payload = {};
    Object.keys(SHEETS_SCHEMA).forEach(sheetName => {
      const sheet = ss.getSheetByName(sheetName);
      const data = sheet.getDataRange().getValues();
      if (data.length <= 1) {
        payload[sheetName] = [];
      } else {
        const headers = data[0];
        payload[sheetName] = data.slice(1).map(row => {
          const obj = {};
          headers.forEach((h, idx) => {
            obj[h] = row[idx];
          });
          return obj;
        });
      }
    });

    return jsonResponse({ status: "ok", data: payload, timestamp: new Date().toISOString() });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    initAllSheets();
    const body = JSON.parse(e.postData.contents);
    const action = body.action || "pushAll";

    if (action === "pushAll" && body.data) {
      Object.keys(SHEETS_SCHEMA).forEach(sheetName => {
        if (Array.isArray(body.data[sheetName])) {
          replaceSheetRows(ss, sheetName, body.data[sheetName]);
        }
      });
      return jsonResponse({ status: "ok", message: "Full sync saved", timestamp: new Date().toISOString() });
    }

    if (action === "upsert" && body.sheet && body.record) {
      upsertRow(ss, body.sheet, body.record);
      return jsonResponse({ status: "ok", message: "Record saved", timestamp: new Date().toISOString() });
    }

    if (action === "delete" && body.sheet && body.id) {
      deleteRow(ss, body.sheet, body.id);
      return jsonResponse({ status: "ok", message: "Record deleted", timestamp: new Date().toISOString() });
    }

    if (action === "resetAll") {
      Object.keys(SHEETS_SCHEMA).forEach(sheetName => {
        const sheet = getOrCreateSheet(ss, sheetName);
        if (sheet.getLastRow() > 1) {
          sheet.deleteRows(2, sheet.getLastRow() - 1);
        }
      });
      return jsonResponse({ status: "ok", message: "All sheets cleared" });
    }

    return jsonResponse({ status: "error", message: "Unknown action" });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function replaceSheetRows(ss, sheetName, records) {
  const sheet = getOrCreateSheet(ss, sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (sheet.getLastRow() > 1) {
    sheet.deleteRows(2, sheet.getLastRow() - 1);
  }
  if (!records || records.length === 0) return;

  const rows = records.map(rec => headers.map(h => {
    const val = rec[h];
    if (val === undefined || val === null) return "";
    if (typeof val === "object") return JSON.stringify(val);
    return val;
  }));

  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

function upsertRow(ss, sheetName, record) {
  const sheet = getOrCreateSheet(ss, sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const keyField = headers[0];
  const keyVal = String(record[keyField] || "");
  const data = sheet.getDataRange().getValues();
  const rowValues = headers.map(h => {
    const val = record[h];
    if (val === undefined || val === null) return "";
    if (typeof val === "object") return JSON.stringify(val);
    return val;
  });

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === keyVal && keyVal !== "") {
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([rowValues]);
      return;
    }
  }
  sheet.appendRow(rowValues);
}

function deleteRow(ss, sheetName, idVal) {
  const sheet = getOrCreateSheet(ss, sheetName);
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === String(idVal)) {
      sheet.deleteRow(i + 1);
    }
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
