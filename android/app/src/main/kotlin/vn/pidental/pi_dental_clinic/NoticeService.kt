package vn.pidental.pi_dental_clinic

import android.Manifest
import android.app.*
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import io.flutter.plugin.common.MethodChannel
import java.util.UUID

private val channels = mapOf("appointments" to "Lịch hẹn", "operations" to "Hàng đợi", "access" to "Quyền truy cập")
private val uuid = Regex("[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}")
private const val action = "vn.pidental.OPEN_NOTICE"
private fun Context.store() = getSharedPreferences("notice_installation", Context.MODE_PRIVATE)
private fun Context.manager() = getSystemService(NotificationManager::class.java)
private fun owner() = FirebaseAuth.getInstance().currentUser?.uid

class NoticeService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Handler(Looper.getMainLooper()).post { NoticeBridge.active?.invokeMethod("refresh", null) }
    }
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.notification == null) present(this, message.data)
    }
}

@Synchronized
internal fun present(context: Context, data: Map<String,String>) {
    if (data.keys != setOf("version","id","kind") || data["version"] != "1") return
    val id = data["id"]?.takeIf(uuid::matches) ?: return
    val channel = when (data["kind"]) {
        "booking","confirmed","cancelled","moved","reminder" -> "appointments"
        "checkin","assigned" -> "operations"
        "review","approved","rejected" -> "access"
        else -> return
    }
    val prefs = context.store()
    val account = owner() ?: return
    if (account != prefs.getString("owner", null) || !context.manager().areNotificationsEnabled()) return
    val recent = prefs.getString("recent","").orEmpty().split(',').filter { it.isNotBlank() }
    if (id in recent) return
    val nonce = UUID.randomUUID().toString()
    val intent = Intent(context, MainActivity::class.java).setAction(action)
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        .putExtra("notice", id).putExtra("nonce", nonce)
    val tap = PendingIntent.getActivity(context,id.hashCode(),intent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context,channel) else Notification.Builder(context)
    val notification = builder.setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("PiDental").setContentText("Bạn có thông báo mới. Mở PiDental để xem.")
        .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).setAutoCancel(true).build()
    try {
        val editor = prefs.edit().putString(id,nonce).putString("recent",(recent+id).takeLast(256).joinToString(","))
        if (recent.size >= 256) editor.remove(recent.first())
        editor.apply()
        context.manager().notify(id,0,notification)
        Handler(Looper.getMainLooper()).post { NoticeBridge.active?.invokeMethod("received",null) }
    } catch (_: SecurityException) { /* Permission changed during delivery. */ }
}

class NoticeBridge(private val activity: MainActivity) {
    companion object { var active: MethodChannel? = null }
    private var permission: MethodChannel.Result? = null
    private val prefs get() = activity.store()
    private var pending: String? = null
    private var ready = false

    fun receive(intent: Intent) {
        if (intent.action != action || intent.data != null || intent.extras?.keySet() != setOf("notice","nonce")) return
        val id = intent.getStringExtra("notice")?.takeIf(uuid::matches) ?: return
        val nonce = prefs.getString(id,null) ?: return
        if (intent.getStringExtra("nonce") != nonce) return
        prefs.edit().remove(id).apply()
        if (ready) active?.invokeMethod("tap",id) else pending = id
    }

    fun attach(channel: MethodChannel) {
        active = channel
        receive(activity.intent)
        if (Build.VERSION.SDK_INT >= 26) channels.forEach { (id,name) ->
            activity.manager().createNotificationChannel(NotificationChannel(id,name,NotificationManager.IMPORTANCE_DEFAULT))
        }
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "initial" -> { ready=true; result.success(pending); pending=null }
                "enable" -> {
                    if (permission != null) return@setMethodCallHandler result.success(null)
                    val first = !prefs.getBoolean("asked",false)
                    prefs.edit().putBoolean("asked",true).apply()
                    if (Build.VERSION.SDK_INT >= 33 && !activity.manager().areNotificationsEnabled() && first) {
                        permission = result
                        activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),190)
                    } else sync(result)
                }
                "sync" -> sync(result)
                "registered" -> {
                    val valid = call.arguments != null && call.arguments == prefs.getString("installation",null)
                    if (valid) prefs.edit().putString("owner",owner()).apply()
                    result.success(null)
                }
                "logout" -> {
                    val id = prefs.getString("installation",null)
                    activity.manager().cancelAll()
                    prefs.edit().clear().putBoolean("asked",prefs.getBoolean("asked",false)).apply()
                    pending=null
                    result.success(id?.let { mapOf("installation" to it) })
                }
                else -> result.notImplemented()
            }
        }
    }

    fun permissionResult() {
        val result = permission ?: return
        permission = null
        sync(result)
    }

    private fun sync(result: MethodChannel.Result) {
        if (!prefs.getBoolean("asked",false)) return result.success(null)
        val id = prefs.getString("installation",null) ?: UUID.randomUUID().toString()
        prefs.edit().putString("installation",id).apply()
        if (!activity.manager().areNotificationsEnabled()) {
            prefs.edit().remove("owner").apply()
            return result.success(mapOf("installation" to id))
        }
        val user = owner() ?: return result.success(null)
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (task.isSuccessful && user == owner() && id == prefs.getString("installation",null))
                result.success(mapOf("installation" to id,"token" to task.result))
            else result.success(null)
        }
    }
}
