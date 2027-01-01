package vn.pidental.pi_dental_clinic

import android.app.Activity
import android.content.Intent
import android.graphics.BitmapFactory
import java.io.File

class ReportSink : Activity()

fun inspectReport(activity: Activity, intent: Intent, text: String, png: ByteArray?) {
    check(intent.action == Intent.ACTION_SEND && intent.getStringExtra(Intent.EXTRA_TEXT) == text)
    check(text.contains("pidental-dev://reports/open?") && !text.contains("@example.test"))
    val folder = File(activity.cacheDir, "report-shares")
    val old = File(folder, "report-00000000-0000-0000-0000-000000000000.png")
    val unrelated = File(folder, "other.png")
    if (png == null) {
        check(intent.type == "text/plain" && text.contains("Phát hành ròng"))
        folder.mkdirs()
        for (file in listOf(old, unrelated)) {
            file.writeText("test")
            check(file.setLastModified(10000))
        }
        android.util.Log.i("ReportTest", "PI_NATIVE_TEXT")
    } else {
        check(intent.type == "image/png" && !old.exists() && unrelated.exists())
        val uri = intent.clipData!!.getItemAt(0).uri!!
        check(uri.scheme == "content" && uri.authority == activity.packageName + ".reportfiles")
        check(intent.getParcelableExtra<android.net.Uri>(Intent.EXTRA_STREAM) == uri)
        check(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        val bytes = activity.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
        check(bytes.contentEquals(png))
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        check(options.outMimeType == "image/png" && options.outWidth == 1080 && options.outHeight in 1..4096)
        android.util.Log.i("ReportTest", "PI_NATIVE_PNG")
    }
}
