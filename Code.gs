/**
 * ============================================================================
 * GOOGLE APPS SCRIPT BACKEND (Code.gs)
 * Database Google Drive (JSON Store + Image Uploader untuk Kuitansi & Katalog)
 * Developer: by : ahmad fd
 * ============================================================================
 */

const DEFAULT_FOLDER_ID = "";
const DB_FILENAME = "database_usaha_kayu_master.json";

function doGet(e) {
  return handleRequest(e, "GET");
}

function doPost(e) {
  return handleRequest(e, "POST");
}

function handleRequest(e, method) {
  try {
    let params = {};
    if (method === "GET") {
      params = e.parameter || {};
    } else if (e.postData && e.postData.contents) {
      params = JSON.parse(e.postData.contents);
    }

    const action = params.action || "load_db";
    const folderId = params.folderId || DEFAULT_FOLDER_ID;
    const folder = getTargetFolder(folderId);

    if (action === "load_db") {
      const dbData = readJsonDatabase(folder);
      return jsonResponse({ status: "success", data: dbData, timestamp: new Date().toISOString() });
    }

    if (action === "save_db") {
      const payload = params.data;
      if (!payload) throw new Error("Data payload kosong.");
      writeJsonDatabase(folder, payload);
      return jsonResponse({ status: "success", message: "Database berhasil disinkronkan ke Google Drive.", timestamp: new Date().toISOString() });
    }

    if (action === "upload_image") {
      const base64Data = params.base64;
      const fileName = params.fileName || ("file_" + Date.now() + ".png");
      const mimeType = params.mimeType || "image/png";
      if (!base64Data) throw new Error("Data gambar base64 tidak ditemukan.");

      const cleanBase64 = base64Data.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, "");
      const decoded = Utilities.base64Decode(cleanBase64);
      const blob = Utilities.newBlob(decoded, mimeType, fileName);

      const mediaFolder = getOrCreateSubfolder(folder, "Media_Kuitansi_Katalog");
      const file = mediaFolder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

      const fileId = file.getId();
      const directUrl = "https://drive.google.com/uc?export=view&id=" + fileId;

      return jsonResponse({
        status: "success",
        fileId: fileId,
        url: directUrl,
        viewUrl: file.getUrl()
      });
    }

    return jsonResponse({ status: "error", message: "Action tidak dikenali: " + action });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function getTargetFolder(folderId) {
  if (folderId && folderId !== "MASUKKAN_FOLDER_ID_GOOGLE_DRIVE_DI_SINI") {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (e) {}
  }
  const rootFolders = DriveApp.getFoldersByName("DB_APLIKASI_USAHA_KAYU");
  if (rootFolders.hasNext()) {
    return rootFolders.next();
  }
  return DriveApp.createFolder("DB_APLIKASI_USAHA_KAYU");
}

function getOrCreateSubfolder(parentFolder, subName) {
  const subs = parentFolder.getFoldersByName(subName);
  if (subs.hasNext()) return subs.next();
  return parentFolder.createFolder(subName);
}

function readJsonDatabase(folder) {
  const files = folder.getFilesByName(DB_FILENAME);
  if (!files.hasNext()) {
    return null;
  }
  const file = files.next();
  const content = file.getBlob().getDataAsString("UTF-8");
  return JSON.parse(content);
}

function writeJsonDatabase(folder, dataObj) {
  const jsonString = JSON.stringify(dataObj, null, 2);
  const files = folder.getFilesByName(DB_FILENAME);
  if (files.hasNext()) {
    const file = files.next();
    file.setContent(jsonString);
  } else {
    folder.createFile(DB_FILENAME, jsonString, MimeType.PLAIN_TEXT);
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
