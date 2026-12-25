# MYBALANCE WebView wrapper. Keep JavascriptInterface methods if minify is enabled later.
-keepclassmembers class com.mybalance.app.BlobDownloadBridge {
    @android.webkit.JavascriptInterface <methods>;
}
