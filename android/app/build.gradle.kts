import groovy.json.JsonSlurper
import java.security.PrivateKey
import java.security.cert.X509Certificate
import java.security.KeyStore
import java.security.MessageDigest
import java.util.Base64

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
    id("com.google.gms.google-services")
}

android {
    namespace = "vn.pidental.pi_dental_clinic"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "vn.pidental.pi_dental_clinic"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    flavorDimensions += "environment"
    signingConfigs {
        create("distribution") {
            storeType = "PKCS12"
            storeFile = System.getenv("ANDROID_KEYSTORE_PATH")?.let { file(it) }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    productFlavors {
        create("dev") {
            dimension = "environment"
            signingConfig = signingConfigs.getByName("debug")
            manifestPlaceholders["appLabel"] = "PiDental DEV"
            manifestPlaceholders["reportScheme"] = "pidental-dev"
        }
        create("prod") {
            dimension = "environment"
            applicationIdSuffix = ".prod"
            signingConfig = signingConfigs.getByName("distribution")
            manifestPlaceholders["appLabel"] = "PiDental"
            manifestPlaceholders["reportScheme"] = "pidental"
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    // Initialize the default Firebase app without enabling analytics or sign-in.
    implementation("com.google.firebase:firebase-common")
    implementation("com.google.firebase:firebase-messaging")
    implementation("com.google.firebase:firebase-auth")
}

// Verify the exact input selected by Google Services, including variant overrides.
val prodProject = "first-scarab-454506-e4"
val prodApp = "1:350103281731:android:02c068acc18da03e5e74f6"
val prodApi = ""
val prodSigningSha256 = "81e2cf70e04f66b7c4863577fa2c9187dce868f30eeb01a9ab21ed097830dd26"
val dartDefines = providers.gradleProperty("dart-defines").orElse("")
val productionStore = android.signingConfigs.getByName("distribution").storeFile
val verifyUploadKey = tasks.register("verifyUploadKey") {
    doLast {
        check(listOf("KEYSTORE_PATH", "KEYSTORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD", "PACKAGE_NAME").all {
            !System.getenv("ANDROID_$it").isNullOrBlank()
        }) { "Production signing required" }
        check(System.getenv("ANDROID_PACKAGE_NAME") == "vn.pidental.pi_dental_clinic.prod")
        val store = KeyStore.getInstance("PKCS12")
        requireNotNull(productionStore).inputStream().use {
            store.load(it, System.getenv("ANDROID_KEYSTORE_PASSWORD").toCharArray())
        }
        val alias = System.getenv("ANDROID_KEY_ALIAS")
        check(store.getKey(alias, System.getenv("ANDROID_KEY_PASSWORD").toCharArray()) is PrivateKey)
        val certificate = store.getCertificate(alias) as X509Certificate
        certificate.checkValidity()
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(certificate.encoded)
            .joinToString("") { "%02x".format(it) }
        check(fingerprint == prodSigningSha256) { "Unapproved Upload Key" }
    }
}

androidComponents.onVariants { variant ->
    val prod = variant.flavorName == "prod"
    val id = variant.applicationId
    val config = file("src/${variant.flavorName}/google-services.json")
    val release = variant.buildType == "release"
    val variantName = variant.name.replaceFirstChar { it.uppercase() }
    if (prod) {
        tasks.matching { it.name == "pre${variantName}Build" }.configureEach {
            dependsOn(verifyUploadKey)
        }
    }
    tasks.matching { it.name == "process${variantName}GoogleServices" }.configureEach {
        inputs.property("expectedFirebaseApp", if (prod) prodApp else "dev")
        // Always validate, including when only signing or Dart inputs changed.
        outputs.upToDateWhen { false }
        outputs.cacheIf { false }
        doFirst {
            check(config.isFile && inputs.files.files.firstOrNull { it.isFile && it.name == "google-services.json" } == config) {
                "Expected flavor-specific Firebase configuration in src/${if(prod) "prod" else "dev"}"
            }
            val data = JsonSlurper().parse(config) as Map<*, *>
            val project = (data["project_info"] as Map<*, *>)["project_id"]
            val automated = id.get() == "vn.pidental.pi_dental_clinic.automated"
            val expected = when {
                prod -> prodProject
                automated -> "demo-pidental-test"
                else -> "examplegcm123"
            }
            val app = when {
                prod -> prodApp
                automated -> "1:123456789000:android:1234567890abcdef"
                else -> "1:400953476170:android:4598ac7bae5a4edba592b3"
            }
            check(expected.isNotBlank() && project == expected && (!automated || !prod && !release))
            check((data["project_info"] as Map<*, *>)["project_number"] == app.split(":")[1]) {
                "Firebase project number mismatch"
            }
            val clients = (data["client"] as List<*>).map { (it as Map<*, *>)["client_info"] as Map<*, *> }
            check(clients.single { (it["android_client_info"] as Map<*, *>)["package_name"] == id.get() }["mobilesdk_app_id"] == app)
            if (prod) {
                val origins = dartDefines.get().split(",").map {
                    String(Base64.getDecoder().decode(it), Charsets.UTF_8)
                }.filter { it.startsWith("API_BASE_URL=") }
                check(release && prodApi.matches(Regex("https://[a-z0-9.-]+")) &&
                    origins == listOf("API_BASE_URL=$prodApi") && prodProject != "examplegcm123") {
                    "Expected approved production release origin and Firebase project"
                }
                check(id.get() == System.getenv("ANDROID_PACKAGE_NAME")) { "Incorrect production package" }
            }
        }
    }
}
