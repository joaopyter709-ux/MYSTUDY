package com.mybalance.app

import android.webkit.JavascriptInterface

class BlobDownloadBridge(
    private val onFile: (filename: String, mimeType: String, base64: String) -> Unit
) {
    @JavascriptInterface
    fun saveBase64File(filename: String?, mimeType: String?, base64: String?) {
        if (filename.isNullOrBlank() || base64.isNullOrBlank()) return
        onFile(filename, mimeType ?: "application/octet-stream", base64)
    }
}
