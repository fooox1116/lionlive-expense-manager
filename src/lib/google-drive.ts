import { google } from "googleapis";

function getGoogleAuth() {
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: (process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/drive.file"],
  });
  return auth;
}

export async function uploadReceipt(
  file: Buffer,
  filename: string,
  mimeType: string
): Promise<{ fileId: string; webViewLink: string }> {
  const auth = getGoogleAuth();
  const drive = google.drive({ version: "v3", auth });
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;

  let lastError: Error | null = null;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // Upload the file
      const createResponse = await drive.files.create({
        requestBody: {
          name: filename,
          parents: folderId ? [folderId] : undefined,
        },
        media: {
          mimeType,
          body: require("stream").Readable.from(file),
        },
        fields: "id, webViewLink",
      });

      const fileId = createResponse.data.id;
      if (!fileId) {
        throw new Error("File upload succeeded but no file ID was returned");
      }

      // Set the file to be viewable by anyone with the link
      await drive.permissions.create({
        fileId,
        requestBody: {
          role: "reader",
          type: "anyone",
        },
      });

      // Fetch the updated web view link
      const getResponse = await drive.files.get({
        fileId,
        fields: "webViewLink",
      });

      const webViewLink =
        getResponse.data.webViewLink ??
        `https://drive.google.com/file/d/${fileId}/view`;

      return { fileId, webViewLink };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.error(
        `Upload attempt ${attempt}/${maxAttempts} failed:`,
        lastError.message
      );

      if (attempt < maxAttempts) {
        // Brief pause before retry
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  throw lastError ?? new Error("Upload failed after all retry attempts");
}

export async function deleteReceipt(fileId: string): Promise<void> {
  const auth = getGoogleAuth();
  const drive = google.drive({ version: "v3", auth });

  try {
    await drive.files.delete({ fileId });
  } catch (error) {
    console.error(
      "Failed to delete receipt from Drive:",
      error instanceof Error ? error.message : error
    );
    throw error;
  }
}
