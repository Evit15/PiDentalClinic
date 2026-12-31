package vn.pidental.pi_dental_clinic

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

class ReportBridge(private val activity: Activity) {
    private lateinit var channel: MethodChannel
    private val worker = Executors.newSingleThreadExecutor()
    private var pending: String? = null
    private var ready = false
    private var busy = false
    private var generation = 0
    private val directory get() = File(activity.cacheDir, "report-shares")

    fun invalidate() { generation++ }
    fun dispose() {
        invalidate()
        worker.shutdown()
    }

    fun receive(intent: Intent) {
        if (intent.action != Intent.ACTION_VIEW) return
        invalidate()
        val link = intent.dataString.orEmpty().takeIf { it.length <= 512 } ?: ""
        intent.data = null
        if (ready) channel.invokeMethod("link", link) else pending = link
    }

    private fun cleanup() {
        val cutoff = System.currentTimeMillis() - 24 * 3600000L
        val owned = Regex("report-[a-f0-9-]{36}\\.png")
        directory.listFiles()?.filter {
            owned.matches(it.name) && it.lastModified() < cutoff
        }?.forEach { it.delete() }
    }

    fun attach(messenger: BinaryMessenger) {
        receive(activity.intent)
        worker.execute { runCatching { cleanup() } }
        channel = MethodChannel(messenger, "pidental/reports")
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "initial" -> {
                    ready = true
                    result.success(pending)
                    pending = null
                }
                "share" -> {
                    val text = call.argument<String>("text")
                    val png = call.argument<ByteArray>("png")
                    if (busy || text.isNullOrBlank() || (png != null && png.size !in 1..6000000)) {
                        result.error("invalid", null, null)
                    } else {
                        busy = true
                        val key = generation
                        worker.execute {
                            val send = runCatching { prepare(text, png) }
                            activity.runOnUiThread {
                                busy = false
                                try {
                                    check(key == generation && !activity.isDestroyed && !activity.isFinishing)
                                    val intent = send.getOrThrow()
                                    check(intent.resolveActivity(activity.packageManager) != null)
                                    activity.startActivity(Intent.createChooser(intent, "Chia sẻ báo cáo"))
                                    result.success(null)
                                } catch (_: Exception) {
                                    result.error("share", null, null)
                                }
                            }
                        }
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun prepare(text: String, png: ByteArray?): Intent {
        cleanup()
        val send = Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT, text)
        send.type = if (png == null) "text/plain" else "image/png"
        if (png != null) {
            directory.mkdirs()
            val file = File(directory, "report-${UUID.randomUUID()}.png")
            try {
                file.writeBytes(png)
                val uri = FileProvider.getUriForFile(activity, activity.packageName + ".reportfiles", file)
                send.putExtra(Intent.EXTRA_STREAM, uri)
                send.clipData = ClipData.newRawUri("PNG", uri)
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (error: Exception) {
                file.delete()
                throw error
            }
        }
        return send
    }
}
