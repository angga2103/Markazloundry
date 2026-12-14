package com.markazlaundry.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var printWebViewRef: WebView? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingBackupContent: String? = null
    private var lastBackPressedTime: Long = 0L
    private val btExecutor = Executors.newSingleThreadExecutor()

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    private val createDocumentLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        val content = pendingBackupContent
        pendingBackupContent = null
        if (uri != null && content != null) {
            try {
                contentResolver.openOutputStream(uri)?.use { output ->
                    output.write(content.toByteArray(Charsets.UTF_8))
                }
                Toast.makeText(this, "File berhasil disimpan!", Toast.LENGTH_SHORT).show()
            } catch (e: IOException) {
                Toast.makeText(this, "Gagal menyimpan file: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private val btPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val connectGranted = results[Manifest.permission.BLUETOOTH_CONNECT] == true
        if (connectGranted) {
            Toast.makeText(this, "Izin Bluetooth diberikan. Silakan coba lagi.", Toast.LENGTH_SHORT).show()
        } else {
            Toast.makeText(this, "Izin Bluetooth ditolak.", Toast.LENGTH_SHORT).show()
        }
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (req != null) {
            if (granted) {
                req.grant(req.resources)
            } else {
                req.deny()
                Toast.makeText(this, "Izin kamera ditolak. Aktifkan izin kamera di Pengaturan untuk memindai QR.", Toast.LENGTH_LONG).show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)

        rootContainer = FrameLayout(this)
        webView = WebView(this)
        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }
        applySystemBarTheme(false)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowContentAccess = true
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                if (uri.host == APP_HOST) {
                    return false
                }
                openExternalUrl(uri)
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val tempWebView = WebView(view.context)
                tempWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        v: WebView,
                        request: WebResourceRequest
                    ): Boolean {
                        openExternalUrl(request.url)
                        tempWebView.destroy()
                        return true
                    }

                    @Suppress("DEPRECATION")
                    override fun shouldOverrideUrlLoading(v: WebView, url: String): Boolean {
                        openExternalUrl(Uri.parse(url))
                        tempWebView.destroy()
                        return true
                    }
                }
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                transport.webView = tempWebView
                resultMsg.sendToTarget()
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val wantsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    if (!wantsCamera) {
                        request.deny()
                        return@runOnUiThread
                    }
                    val hasCam = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.CAMERA
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasCam) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermissionRequest?.deny()
                        pendingWebPermissionRequest = request
                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (_: ActivityNotFoundException) {
                    this@MainActivity.filePathCallback = null
                    Toast.makeText(
                        this@MainActivity,
                        "Tidak dapat membuka pemilih file.",
                        Toast.LENGTH_SHORT
                    ).show()
                    false
                }
            }
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(APP_URL)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ return window.__onModalBackRequest ? window.__onModalBackRequest() : false; })();"
                ) { result ->
                    if (result == "true") {
                        return@evaluateJavascript
                    }
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        val now = System.currentTimeMillis()
                        if (now - lastBackPressedTime < 2000L) {
                            finish()
                        } else {
                            lastBackPressedTime = now
                            Toast.makeText(
                                this@MainActivity,
                                "Tekan sekali lagi untuk keluar",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                }
            }
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        btExecutor.shutdownNow()
        printWebViewRef?.destroy()
        webView.destroy()
        super.onDestroy()
    }

    private fun hasBluetoothConnectPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun hasBluetoothScanPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_SCAN) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun requestBluetoothPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runOnUiThread {
                btPermissionLauncher.launch(
                    arrayOf(
                        Manifest.permission.BLUETOOTH_CONNECT,
                        Manifest.permission.BLUETOOTH_SCAN
                    )
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun applySystemBarTheme(isDark: Boolean) {
        val bgColor = if (isDark) Color.parseColor("#0F172A") else Color.parseColor("#FFFFFF")
        rootContainer.setBackgroundColor(bgColor)
        window.statusBarColor = bgColor
        window.navigationBarColor = bgColor
        val controller = WindowInsetsControllerCompat(window, rootContainer)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark
    }

    private fun openExternalUrl(uri: Uri) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(
                this,
                "Tidak ada aplikasi yang dapat membuka tautan ini.",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun setSystemBarTheme(isDark: Boolean) {
            runOnUiThread {
                applySystemBarTheme(isDark)
            }
        }

        @JavascriptInterface
        fun saveBackupFile(filename: String, content: String) {
            runOnUiThread {
                pendingBackupContent = content
                createDocumentLauncher.launch(filename)
            }
        }

        @JavascriptInterface
        fun shareReceiptImage(base64Png: String, filename: String, caption: String) {
            runOnUiThread {
                try {
                    val bytes = Base64.decode(base64Png, Base64.DEFAULT)
                    val sharedDir = File(cacheDir, "shared").apply { mkdirs() }
                    val file = File(sharedDir, filename.ifBlank { "nota_laundry.png" })
                    file.writeBytes(bytes)

                    val uri = FileProvider.getUriForFile(
                        this@MainActivity,
                        "${packageName}.fileprovider",
                        file
                    )
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "image/png"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        putExtra(Intent.EXTRA_TEXT, caption)
                        clipData = ClipData.newRawUri("Nota PNG", uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    val chooser = Intent.createChooser(intent, "Bagikan Nota").apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(chooser)
                } catch (e: Exception) {
                    Toast.makeText(
                        this@MainActivity,
                        "Gagal membagikan gambar: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }

        @JavascriptInterface
        fun printHtml(htmlContent: String, jobName: String) {
            runOnUiThread {
                val pWebView = WebView(this@MainActivity)
                printWebViewRef = pWebView
                pWebView.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String) {
                        val printManager = getSystemService(Context.PRINT_SERVICE) as PrintManager
                        val adapter = pWebView.createPrintDocumentAdapter(jobName.ifBlank { "Nota_MarkazLaundry" })
                        printManager.print(jobName, adapter, PrintAttributes.Builder().build())
                    }
                }
                pWebView.loadDataWithBaseURL(null, htmlContent, "text/html", "UTF-8", null)
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        fun getPairedBluetoothPrinters(): String {
            val out = JSONObject()
            if (!hasBluetoothConnectPermission()) {
                requestBluetoothPermissions()
                out.put("devices", JSONArray())
                out.put("error", "Izinkan akses Bluetooth terlebih dahulu, lalu ketuk Cari Printer lagi.")
                return out.toString()
            }

            val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = btManager?.adapter
            if (adapter == null || !adapter.isEnabled) {
                out.put("devices", JSONArray())
                out.put("error", "Bluetooth belum aktif di perangkat Anda.")
                return out.toString()
            }

            val arr = JSONArray()
            for (device in adapter.bondedDevices) {
                val item = JSONObject()
                item.put("name", device.name ?: "Printer Bluetooth")
                item.put("address", device.address)
                arr.put(item)
            }
            out.put("devices", arr)
            return out.toString()
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        fun printEscPosAsync(requestId: String, macAddress: String, base64Bytes: String) {
            btExecutor.execute {
                var ok = false
                var msg = "Berhasil dicetak!"
                if (!hasBluetoothConnectPermission()) {
                    requestBluetoothPermissions()
                    msg = "Izinkan akses Bluetooth terlebih dahulu, lalu coba cetak lagi."
                } else {
                    val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                    val adapter = btManager?.adapter
                    if (adapter == null || !adapter.isEnabled) {
                        msg = "Bluetooth belum aktif."
                    } else {
                        var socket: BluetoothSocket? = null
                        try {
                            val device = adapter.getRemoteDevice(macAddress)
                            val bytes = Base64.decode(base64Bytes, Base64.DEFAULT)
                            val sppUuid = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

                            if (hasBluetoothScanPermission()) {
                                try {
                                    adapter.cancelDiscovery()
                                } catch (_: SecurityException) {
                                    // Safe to skip cancelDiscovery if scan permission is restricted
                                }
                            }

                            socket = try {
                                val s = device.createRfcommSocketToServiceRecord(sppUuid)
                                s.connect()
                                s
                            } catch (primaryErr: Exception) {
                                // Fallback to RFCOMM channel 1 for thermal printers like RPP02N
                                val method = device.javaClass.getMethod(
                                    "createRfcommSocket",
                                    Int::class.javaPrimitiveType
                                )
                                val fallback = method.invoke(device, 1) as BluetoothSocket
                                fallback.connect()
                                fallback
                            }

                            val os = socket.outputStream
                            val chunkSize = 1024
                            var offset = 0
                            while (offset < bytes.size) {
                                val count = minOf(chunkSize, bytes.size - offset)
                                os.write(bytes, offset, count)
                                os.flush()
                                offset += count
                                Thread.sleep(20)
                            }
                            Thread.sleep(250)
                            ok = true
                        } catch (e: Exception) {
                            ok = false
                            msg = "Gagal cetak ke printer: ${e.message ?: "koneksi gagal"}"
                        } finally {
                            try {
                                socket?.close()
                            } catch (_: IOException) {
                            }
                        }
                    }
                }

                val safeReq = JSONObject.quote(requestId)
                val safeMsg = JSONObject.quote(msg)
                runOnUiThread {
                    webView.evaluateJavascript(
                        "window.__onBluetoothPrintResult && window.__onBluetoothPrintResult($safeReq, $ok, $safeMsg);",
                        null
                    )
                }
            }
        }
    }

    companion object {
        private const val APP_HOST = "appassets.androidplatform.net"
        private const val APP_URL = "https://$APP_HOST/assets/www/index.html"
    }
}
