package com.mybalance.app

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var root: View
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var splashOverlay: View
    private lateinit var offlineOverlay: View
    private lateinit var retryButton: Button

    private val popupDialogs = mutableListOf<Dialog>()
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pageLoadedOnce = false
    private var showingOffline = false

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback == null) return@registerForActivityResult
            val data = result.data
            val uris = when {
                result.resultCode != RESULT_OK -> null
                data?.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
                }
                data?.data != null -> arrayOf(data.data!!)
                else -> null
            }
            callback.onReceiveValue(uris)
        }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            runOnUiThread {
                if (showingOffline) loadApp()
            }
        }

        override fun onLost(network: Network) {
            runOnUiThread {
                if (!isOnline() && !pageLoadedOnce) showOffline()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        applySystemBars()

        root = findViewById(R.id.root)
        webView = findViewById(R.id.webView)
        progressBar = findViewById(R.id.progressBar)
        splashOverlay = findViewById(R.id.splashOverlay)
        offlineOverlay = findViewById(R.id.offlineOverlay)
        retryButton = findViewById(R.id.retryButton)

        retryButton.setOnClickListener { loadApp() }
        configureCookies()
        configureWebView(webView, isPopup = false)
        registerBackHandler()
        registerNetworkCallback()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            splashOverlay.visibility = View.GONE
        } else {
            loadApp()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        CookieManager.getInstance().flush()
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        unregisterNetworkCallback()
        dismissAllPopups()
        webView.apply {
            stopLoading()
            loadUrl("about:blank")
            removeJavascriptInterface(JS_BRIDGE_NAME)
            destroy()
        }
        super.onDestroy()
    }

    private fun applySystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = getColor(R.color.obsidian)
        window.navigationBarColor = getColor(R.color.obsidian)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
    }

    private fun configureCookies() {
        CookieManager.getInstance().setAcceptCookie(true)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView, isPopup: Boolean) {
        CookieManager.getInstance().setAcceptThirdPartyCookies(target, true)

        target.setBackgroundColor(getColor(R.color.obsidian))
        target.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportZoom(true)
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            userAgentString = chromeMobileUserAgent()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        if (!isPopup) {
            target.addJavascriptInterface(
                BlobDownloadBridge { filename, mimeType, base64 ->
                    runOnUiThread { saveBase64Download(filename, mimeType, base64) }
                },
                JS_BRIDGE_NAME
            )
            target.setDownloadListener(downloadListener)
        }

        target.webViewClient = AppWebViewClient(isPopup)
        target.webChromeClient = AppWebChromeClient(isPopup)
    }

    private fun chromeMobileUserAgent(): String {
        val defaultUa = WebSettings.getDefaultUserAgent(this)
        return defaultUa
            .replace("; wv", "")
            .replace(" Version/4.0", "")
            .replace(Regex("Version/\\d+\\.\\d+ "), "")
    }

    private fun loadApp() {
        if (!isOnline()) {
            showOffline()
            return
        }
        showingOffline = false
        offlineOverlay.visibility = View.GONE
        if (!pageLoadedOnce) splashOverlay.visibility = View.VISIBLE
        webView.visibility = View.VISIBLE
        webView.loadUrl(APP_URL)
    }

    private fun showOffline() {
        showingOffline = true
        splashOverlay.visibility = View.GONE
        progressBar.visibility = View.GONE
        offlineOverlay.visibility = View.VISIBLE
    }

    private fun hideSplash() {
        splashOverlay.visibility = View.GONE
    }

    private fun isOnline(): Boolean {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return false
        val network = manager.activeNetwork ?: return false
        val capabilities = manager.getNetworkCapabilities(network) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun registerNetworkCallback() {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return
        manager.registerDefaultNetworkCallback(networkCallback)
    }

    private fun unregisterNetworkCallback() {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return
        try {
            manager.unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
        }
    }

    private fun registerBackHandler() {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    val popup = popupDialogs.lastOrNull()
                    val popupWebView = popup?.findViewById<WebView>(R.id.popupWebView)
                    when {
                        popupWebView != null && popupWebView.canGoBack() -> popupWebView.goBack()
                        popup != null -> dismissPopup(popup)
                        webView.canGoBack() -> webView.goBack()
                        else -> {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        )
    }

    private inner class AppWebViewClient(private val isPopup: Boolean) : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            return handleUrl(view, request.url.toString())
        }

        @Deprecated("Deprecated in Java")
        override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
            return handleUrl(view, url)
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            if (!isPopup) {
                progressBar.visibility = View.VISIBLE
            }
        }

        override fun onPageFinished(view: WebView, url: String?) {
            CookieManager.getInstance().flush()
            if (!isPopup) {
                progressBar.visibility = View.GONE
                pageLoadedOnce = true
                hideSplash()
                injectBlobDownloadHook(view)
            }
        }

        override fun onReceivedError(
            view: WebView,
            request: WebResourceRequest,
            error: WebResourceError
        ) {
            if (!isPopup && request.isForMainFrame) {
                showOffline()
            }
        }

        override fun onReceivedSslError(
            view: WebView,
            handler: SslErrorHandler,
            error: android.net.http.SslError
        ) {
            handler.cancel()
            if (!isPopup) showOffline()
        }
    }

    private inner class AppWebChromeClient(private val isPopup: Boolean) : WebChromeClient() {
        override fun onProgressChanged(view: WebView?, newProgress: Int) {
            if (!isPopup) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }
        }

        override fun onCreateWindow(
            view: WebView,
            isDialog: Boolean,
            isUserGesture: Boolean,
            resultMsg: Message
        ): Boolean {
            val dialog = Dialog(this@MainActivity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
            dialog.setContentView(R.layout.dialog_popup)
            dialog.setCancelable(true)

            val popupWebView = dialog.findViewById<WebView>(R.id.popupWebView)
            val closeButton = dialog.findViewById<Button>(R.id.popupCloseButton)
            configureWebView(popupWebView, isPopup = true)
            popupWebView.setDownloadListener(downloadListener)

            closeButton.setOnClickListener { dismissPopup(dialog) }
            dialog.setOnDismissListener {
                popupDialogs.remove(dialog)
                popupWebView.apply {
                    stopLoading()
                    loadUrl("about:blank")
                    destroy()
                }
            }

            val transport = resultMsg.obj as WebView.WebViewTransport
            transport.webView = popupWebView
            resultMsg.sendToTarget()

            popupDialogs.add(dialog)
            dialog.show()
            dialog.window?.setLayout(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            return true
        }

        override fun onCloseWindow(window: WebView) {
            val dialog = popupDialogs.lastOrNull { dialog ->
                dialog.findViewById<WebView>(R.id.popupWebView) == window
            } ?: popupDialogs.lastOrNull()
            if (dialog != null) dismissPopup(dialog)
        }

        override fun onShowFileChooser(
            webView: WebView?,
            filePathCallback: ValueCallback<Array<Uri>>?,
            fileChooserParams: FileChooserParams?
        ): Boolean {
            this@MainActivity.filePathCallback?.onReceiveValue(null)
            this@MainActivity.filePathCallback = filePathCallback
            val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
            }
            return try {
                fileChooserLauncher.launch(intent)
                true
            } catch (_: ActivityNotFoundException) {
                this@MainActivity.filePathCallback = null
                filePathCallback?.onReceiveValue(null)
                false
            }
        }
    }

    private fun handleUrl(view: WebView, url: String): Boolean {
        val uri = Uri.parse(url)
        val scheme = uri.scheme?.lowercase(Locale.US).orEmpty()

        if (scheme == "intent") {
            return openIntentUri(url)
        }

        if (scheme == "http" || scheme == "https" || scheme == "about" || scheme == "blob" || scheme == "data" || scheme == "javascript") {
            return false
        }

        return openExternalUri(uri)
    }

    private fun openIntentUri(url: String): Boolean {
        return try {
            val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.component = null
            intent.selector = null
            if (intent.resolveActivity(packageManager) != null) {
                startActivity(intent)
                true
            } else {
                val fallback = intent.getStringExtra("browser_fallback_url")
                if (!fallback.isNullOrBlank()) {
                    webView.loadUrl(fallback)
                    true
                } else {
                    val packageName = intent.`package`
                    if (!packageName.isNullOrBlank()) {
                        openExternalUri(Uri.parse("market://details?id=$packageName"))
                    } else {
                        Toast.makeText(this, R.string.external_app_missing, Toast.LENGTH_LONG).show()
                        true
                    }
                }
            }
        } catch (_: Exception) {
            Toast.makeText(this, R.string.external_app_missing, Toast.LENGTH_LONG).show()
            true
        }
    }

    private fun openExternalUri(uri: Uri): Boolean {
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
            true
        } catch (_: Exception) {
            Toast.makeText(this, R.string.external_app_missing, Toast.LENGTH_LONG).show()
            true
        }
    }

    private fun dismissPopup(dialog: Dialog) {
        if (dialog.isShowing) dialog.dismiss()
        popupDialogs.remove(dialog)
    }

    private fun dismissAllPopups() {
        popupDialogs.toList().forEach { dismissPopup(it) }
        popupDialogs.clear()
    }

    private val downloadListener = DownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
        when {
            url.startsWith("blob:") -> {
                webView.evaluateJavascript(
                    blobFetchScript(url, URLUtil.guessFileName(url, contentDisposition, mimeType)),
                    null
                )
            }
            url.startsWith("data:") -> saveDataUrl(url, contentDisposition, mimeType)
            else -> downloadHttpFile(url, userAgent, contentDisposition, mimeType)
        }
    }

    private fun injectBlobDownloadHook(view: WebView) {
        view.evaluateJavascript(BLOB_HOOK_JS, null)
    }

    private fun blobFetchScript(blobUrl: String, filename: String): String {
        val safeName = filename.replace("'", "")
        val safeUrl = blobUrl.replace("'", "")
        return """
            (function() {
              fetch('$safeUrl').then(function(r) { return r.blob(); }).then(function(blob) {
                var reader = new FileReader();
                reader.onloadend = function() {
                  var result = String(reader.result || '');
                  var base64 = result.indexOf(',') >= 0 ? result.split(',')[1] : '';
                  $JS_BRIDGE_NAME.saveBase64File('$safeName', blob.type || 'application/octet-stream', base64);
                };
                reader.readAsDataURL(blob);
              });
            })();
        """.trimIndent()
    }

    private fun saveDataUrl(url: String, contentDisposition: String?, mimeType: String?) {
        try {
            val comma = url.indexOf(',')
            if (comma < 0) throw IllegalArgumentException("invalid data url")
            val meta = url.substring(0, comma)
            val payload = url.substring(comma + 1)
            val bytes = if (meta.contains(";base64")) {
                Base64.decode(payload, Base64.DEFAULT)
            } else {
                Uri.decode(payload).toByteArray()
            }
            val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
            persistDownload(filename, mimeType ?: "application/octet-stream", bytes)
        } catch (_: Exception) {
            Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
        }
    }

    private fun saveBase64Download(filename: String, mimeType: String, base64: String) {
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            persistDownload(sanitizeFilename(filename), mimeType, bytes)
        } catch (_: Exception) {
            Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
        }
    }

    private fun downloadHttpFile(
        url: String,
        userAgent: String,
        contentDisposition: String?,
        mimeType: String?
    ) {
        Thread {
            try {
                val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", userAgent)
                    CookieManager.getInstance().getCookie(url)?.let { setRequestProperty("Cookie", it) }
                    connectTimeout = 20000
                    readTimeout = 30000
                }
                connection.inputStream.use { input ->
                    val bytes = input.readBytes()
                    val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
                    runOnUiThread { persistDownload(filename, mimeType ?: "application/octet-stream", bytes) }
                }
                connection.disconnect()
            } catch (_: Exception) {
                runOnUiThread {
                    Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    private fun persistDownload(filename: String, mimeType: String, bytes: ByteArray) {
        val safeName = sanitizeFilename(filename)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("MediaStore insert failed")
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                    ?: throw IllegalStateException("MediaStore stream failed")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } else {
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val file = File(dir, safeName)
                FileOutputStream(file).use { it.write(bytes) }
            }
            Toast.makeText(this, getString(R.string.download_saved, safeName), Toast.LENGTH_LONG).show()
        } catch (_: Exception) {
            Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
        }
    }

    private fun sanitizeFilename(filename: String): String {
        val cleaned = filename.replace(Regex("[\\\\/:*?\"<>|]"), "_").trim()
        return cleaned.ifBlank { "mybalance-export.csv" }
    }

    companion object {
        const val APP_URL = "https://mybalance-2.ai.studio/"
        const val JS_BRIDGE_NAME = "MyBalanceAndroid"

        private const val BLOB_HOOK_JS = """
            (function() {
              if (window.__mybalanceBlobHook) return;
              window.__mybalanceBlobHook = true;
              document.addEventListener('click', function(event) {
                var target = event.target;
                if (!target) return;
                var anchor = target.closest ? target.closest('a[download]') : null;
                if (!anchor) return;
                var href = anchor.href || '';
                if (href.indexOf('blob:') !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                var filename = anchor.getAttribute('download') || 'mybalance-export.csv';
                fetch(href).then(function(response) { return response.blob(); }).then(function(blob) {
                  var reader = new FileReader();
                  reader.onloadend = function() {
                    var result = String(reader.result || '');
                    var base64 = result.indexOf(',') >= 0 ? result.split(',')[1] : '';
                    MyBalanceAndroid.saveBase64File(filename, blob.type || 'text/csv', base64);
                  };
                  reader.readAsDataURL(blob);
                }).catch(function() {});
              }, true);
            })();
        """
    }
}
