package vn.pidental.pi_dental_clinic

import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.security.MessageDigest
import java.util.UUID

class MainActivity : FlutterActivity() {
    private val reports = ReportBridge(this)
    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        reports.receive(intent)
    }
    override fun onPause() {
        reports.invalidate()
        super.onPause()
    }
    override fun onDestroy() {
        reports.dispose()
        super.onDestroy()
    }
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        reports.attach(flutterEngine.dartExecutor.binaryMessenger)
        val store = getSharedPreferences("pending_payments", MODE_PRIVATE)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pidental/payment")
            .setMethodCallHandler { call, result ->
                // Persist only an opaque retry token and digest. Commit before network I/O.
                val key = MessageDigest.getInstance("SHA-256")
                    .digest((call.arguments as String).toByteArray())
                    .joinToString("") { "%02x".format(it) }
                val token = store.getString(key, null) ?: UUID.randomUUID().toString()
                val saved = when (call.method) {
                    "reserve" -> store.edit().putString(key, token).commit()
                    "clear" -> store.edit().remove(key).commit()
                    else -> return@setMethodCallHandler result.notImplemented()
                }
                if (saved) result.success(token) else result.error("storage", null, null)
            }
    }
}
