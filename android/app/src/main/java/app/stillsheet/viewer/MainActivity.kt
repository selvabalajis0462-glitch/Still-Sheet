package app.stillsheet.viewer

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.util.ArrayDeque
import java.util.Locale
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private data class QueuedPdf(
        val file: File,
        val displayName: String,
    )

    private lateinit var webView: WebView
    private var isPageLoaded: Boolean = false
    private val appHost: String? by lazy { Uri.parse(BuildConfig.APP_URL).host }

    private val pdfQueue: ArrayDeque<QueuedPdf> = ArrayDeque()
    private val queueLock = Any()

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermissionRequest: PermissionRequest? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileChooserCallback
        fileChooserCallback = null
        if (callback == null) return@registerForActivityResult

        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        if (uris != null && uris.isNotEmpty()) {
            callback.onReceiveValue(uris)
            return@registerForActivityResult
        }

        val clipData = result.data?.clipData
        if (clipData != null && clipData.itemCount > 0) {
            val picked = Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
            callback.onReceiveValue(picked)
            return@registerForActivityResult
        }

        val single = result.data?.data
        callback.onReceiveValue(if (single != null) arrayOf(single) else null)
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingPermissionRequest
        pendingPermissionRequest = null
        if (request == null) return@registerForActivityResult
        if (granted) {
            request.grant(request.resources)
        } else {
            request.deny()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#F2F0EB")
        window.navigationBarColor = Color.parseColor("#F2F0EB")
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }

        // Queue any PDF attached to the launch intent immediately while URI permissions are valid
        handleIncomingIntent(intent, notifyWeb = false)

        webView = createWebView()
        setContentView(
            webView,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.settings.cacheMode = if (isOnline()) {
            WebSettings.LOAD_DEFAULT
        } else {
            WebSettings.LOAD_CACHE_ELSE_NETWORK
        }
        webView.loadUrl(BuildConfig.APP_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent, notifyWeb = true)
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.settings.cacheMode = if (isOnline()) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
        }
    }

    override fun onDestroy() {
        synchronized(queueLock) {
            while (pdfQueue.isNotEmpty()) {
                runCatching { pdfQueue.removeFirst().file.delete() }
            }
        }
        pendingPermissionRequest?.deny()
        pendingPermissionRequest = null
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        webView.destroy()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView {
        return WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                builtInZoomControls = false
                displayZoomControls = false
                setSupportZoom(false)
                useWideViewPort = true
                loadWithOverviewMode = true
            }

            addJavascriptInterface(QuietAndroidBridge(), "QuietAndroid")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url ?: return null
                    if (uri.scheme == "https" && uri.host == PDF_BRIDGE_HOST && uri.path == "/pdf") {
                        return handlePdfBridgeRequest(request.method)
                    }
                    return null
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url ?: return false
                    val scheme = uri.scheme?.lowercase(Locale.ROOT)
                    if (scheme == "about" || scheme == "data" || scheme == "blob") {
                        return false
                    }
                    if (uri.host != null && uri.host == appHost) {
                        return false
                    }
                    if (uri.host == PDF_BRIDGE_HOST) {
                        return false
                    }
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    val loadedHost = url?.let { runCatching { Uri.parse(it).host }.getOrNull() }
                    if (loadedHost != null && loadedHost == appHost) {
                        isPageLoaded = true
                        if (hasQueuedPdf()) {
                            dispatchQuietAndroidPdf()
                        }
                    }
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    super.onReceivedError(view, request, error)
                    if (request.isForMainFrame && request.url?.host == appHost) {
                        isPageLoaded = false
                        val safeUrl = BuildConfig.APP_URL.replace("'", "\\'")
                        val offlineHtml = """
                            <!doctype html>
                            <html>
                              <head>
                                <meta name="viewport" content="width=device-width,initial-scale=1" />
                                <style>
                                  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
                                       background:#f2f0eb;color:#1a1a18;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box}
                                  .card{max-width:340px;text-align:center;background:#fff;border:1px solid rgba(26,26,24,.12);
                                        border-radius:18px;padding:28px 22px;box-shadow:0 12px 30px rgba(26,26,24,.08)}
                                  h1{margin:0 0 8px;font-size:20px}
                                  p{margin:0 0 20px;font-size:14px;line-height:1.5;color:#5c5c56}
                                  button{border:none;border-radius:10px;background:#1a1a18;color:#f2f0eb;
                                         padding:11px 20px;font-size:14px;font-weight:600}
                                </style>
                              </head>
                              <body>
                                <div class="card">
                                  <h1>Can't reach Still Sheet</h1>
                                  <p>Connect to the internet once to load the latest version and cache it for offline reading.</p>
                                  <button onclick="window.location.href='$safeUrl'">Try again</button>
                                </div>
                              </body>
                            </html>
                        """.trimIndent()
                        view.loadDataWithBaseURL(null, offlineHtml, "text/html", "utf-8", null)
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    return try {
                        val chooserIntent = params.createIntent().apply {
                            if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                            }
                        }
                        fileChooserLauncher.launch(chooserIntent)
                        true
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }

                override fun onPermissionRequest(request: PermissionRequest) {
                    val needsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    if (!needsCamera) {
                        request.grant(request.resources)
                        return
                    }
                    val granted = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.CAMERA
                    ) == PackageManager.PERMISSION_GRANTED
                    if (granted) {
                        request.grant(request.resources)
                    } else {
                        pendingPermissionRequest?.deny()
                        pendingPermissionRequest = request
                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                    }
                }
            }

            setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                if (url.startsWith("data:", ignoreCase = true)) {
                    saveDataUrlToDownloads(url, contentDisposition, mimeType)
                } else {
                    val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType ?: "application/pdf")
                    Toast.makeText(
                        this@MainActivity,
                        "Saving $fileName...",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    private fun handlePdfBridgeRequest(method: String?): WebResourceResponse {
        val corsHeaders = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Access-Control-Allow-Methods" to "GET, OPTIONS",
            "Access-Control-Allow-Headers" to "*",
            "Cache-Control" to "no-store, no-cache, must-revalidate",
            "Pragma" to "no-cache"
        )

        if (method.equals("OPTIONS", ignoreCase = true)) {
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                204,
                "No Content",
                corsHeaders,
                ByteArrayInputStream(ByteArray(0))
            )
        }

        val current = synchronized(queueLock) { pdfQueue.peekFirst() }
            ?: return WebResourceResponse(
                "text/plain",
                "utf-8",
                404,
                "Not Found",
                corsHeaders,
                ByteArrayInputStream("No queued PDF".toByteArray())
            )

        return try {
            val stream = FileInputStream(current.file)
            WebResourceResponse("application/pdf", null, 200, "OK", corsHeaders, stream)
        } catch (_: Exception) {
            WebResourceResponse(
                "text/plain",
                "utf-8",
                500,
                "Internal Error",
                corsHeaders,
                ByteArrayInputStream("Could not read PDF".toByteArray())
            )
        }
    }

    private fun handleIncomingIntent(intent: Intent?, notifyWeb: Boolean) {
        if (intent == null) return
        val action = intent.action ?: return
        val uris = mutableListOf<Uri>()

        when (action) {
            Intent.ACTION_VIEW -> {
                intent.data?.let { uris.add(it) }
            }
            Intent.ACTION_SEND -> {
                val streamUri = getParcelableUri(intent, Intent.EXTRA_STREAM)
                if (streamUri != null) {
                    uris.add(streamUri)
                } else {
                    intent.data?.let { uris.add(it) }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list = getParcelableUriList(intent, Intent.EXTRA_STREAM)
                uris.addAll(list)
            }
        }

        if (uris.isEmpty()) return

        var queuedCount = 0
        for (uri in uris) {
            if (copyAndQueueUri(uri, intent.type)) {
                queuedCount += 1
            }
        }

        if (queuedCount > 0 && notifyWeb && isPageLoaded) {
            dispatchQuietAndroidPdf()
        }
    }

    private fun copyAndQueueUri(uri: Uri, intentMimeType: String?): Boolean {
        return try {
            val inputStream: InputStream = contentResolver.openInputStream(uri) ?: return false
            val cacheDir = File(cacheDir, "incoming_pdfs").apply { mkdirs() }
            val tempFile = File(cacheDir, "${UUID.randomUUID()}.pdf")

            inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    input.copyTo(output, bufferSize = 64 * 1024)
                }
            }

            if (tempFile.length() == 0L) {
                tempFile.delete()
                return false
            }

            val resolvedName = resolveDisplayName(uri)
            val mime = (intentMimeType ?: contentResolver.getType(uri) ?: "")
                .substringBefore(';')
                .trim()
                .lowercase(Locale.ROOT)
            val explicitPdfMime = mime == "application/pdf" ||
                mime == "application/x-pdf" ||
                mime == "application/acrobat"
            val hasPdfExtension = resolvedName.lowercase(Locale.ROOT).endsWith(".pdf")

            if (!explicitPdfMime && !hasPdfExtension && !hasPdfMagicBytes(tempFile)) {
                tempFile.delete()
                Toast.makeText(this, "That file is not a PDF.", Toast.LENGTH_SHORT).show()
                return false
            }

            val safeName = sanitizeFileName(
                if (hasPdfExtension) resolvedName else "$resolvedName.pdf"
            )

            synchronized(queueLock) {
                pdfQueue.addLast(QueuedPdf(tempFile, safeName))
            }
            true
        } catch (_: Exception) {
            Toast.makeText(this, "Could not open the selected PDF.", Toast.LENGTH_SHORT).show()
            false
        }
    }

    private fun resolveDisplayName(uri: Uri): String {
        var name: String? = null
        if (uri.scheme == "content") {
            runCatching {
                contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            if (idx >= 0) {
                                name = cursor.getString(idx)
                            }
                        }
                    }
            }
        }
        if (name.isNullOrBlank()) {
            name = uri.lastPathSegment?.substringAfterLast('/')
        }
        return name?.takeIf { it.isNotBlank() } ?: "document.pdf"
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[\\\\/:*?\"<>|]"), "_").trim()
        return cleaned.ifEmpty { "document.pdf" }
    }

    private fun hasPdfMagicBytes(file: File): Boolean {
        return try {
            val header = ByteArray(1024)
            val read = FileInputStream(file).use { it.read(header) }
            if (read <= 0) return false
            val text = String(header, 0, read, Charsets.ISO_8859_1)
            text.contains("%PDF-") || text.contains("%PDF")
        } catch (_: Exception) {
            false
        }
    }

    private fun hasQueuedPdf(): Boolean {
        synchronized(queueLock) {
            return pdfQueue.isNotEmpty()
        }
    }

    private fun dispatchQuietAndroidPdf() {
        runOnUiThread {
            if (!::webView.isInitialized) return@runOnUiThread
            webView.evaluateJavascript(
                "try { window.dispatchEvent(new CustomEvent('quiet-android-pdf')); document.dispatchEvent(new CustomEvent('quiet-android-pdf')); } catch (e) {}",
                null
            )
        }
    }

    private fun saveDataUrlToDownloads(dataUrl: String, contentDisposition: String?, mimeType: String?) {
        try {
            val commaIndex = dataUrl.indexOf(',')
            if (commaIndex <= 0) return
            val base64Part = dataUrl.substring(commaIndex + 1)
            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
            val fileName = sanitizeFileName(
                URLUtil.guessFileName("document.pdf", contentDisposition, mimeType ?: "application/pdf")
            )
            val mime = mimeType ?: "application/pdf"

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    Toast.makeText(this, "Saved $fileName to Downloads", Toast.LENGTH_SHORT).show()
                }
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                dir.mkdirs()
                File(dir, fileName).writeBytes(bytes)
                Toast.makeText(this, "Saved $fileName to Downloads", Toast.LENGTH_SHORT).show()
            }
        } catch (_: Exception) {
            Toast.makeText(this, "Could not save file.", Toast.LENGTH_SHORT).show()
        }
    }

    @Suppress("DEPRECATION")
    private fun getParcelableUri(intent: Intent, key: String): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(key, Uri::class.java)
        } else {
            intent.getParcelableExtra(key)
        }
    }

    @Suppress("DEPRECATION")
    private fun getParcelableUriList(intent: Intent, key: String): List<Uri> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableArrayListExtra(key, Uri::class.java) ?: emptyList()
        } else {
            intent.getParcelableArrayListExtra(key) ?: emptyList()
        }
    }

    private inner class QuietAndroidBridge {
        @JavascriptInterface
        fun hasPdf(): Boolean {
            synchronized(queueLock) {
                return pdfQueue.isNotEmpty()
            }
        }

        @JavascriptInterface
        fun getPdfName(): String {
            synchronized(queueLock) {
                return pdfQueue.peekFirst()?.displayName ?: ""
            }
        }

        @JavascriptInterface
        fun getPdfBase64(): String {
            val file = synchronized(queueLock) { pdfQueue.peekFirst()?.file } ?: return ""
            return try {
                Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun clearPdf() {
            val hasMore: Boolean
            synchronized(queueLock) {
                val removed = pdfQueue.pollFirst()
                if (removed != null) {
                    runCatching { removed.file.delete() }
                }
                hasMore = pdfQueue.isNotEmpty()
            }
            if (hasMore) {
                dispatchQuietAndroidPdf()
            }
        }
    }

    companion object {
        private const val PDF_BRIDGE_HOST = "quietpdf.local"
    }
}
