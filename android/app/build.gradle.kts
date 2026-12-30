plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/** Chave fixa do APK, preparada pelo workflow. Sem ela (build local ou pull request), usa a de debug. */
val keystoreFile: String? = System.getenv("ANDROID_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }
/** Cada build publicado é uma versão mais nova que a anterior. */
val buildNumber: Int = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "br.com.bsbalternados.radar"
    compileSdk = 34

    defaultConfig {
        applicationId = "br.com.bsbalternados.radar"
        minSdk = 26
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("stable") {
                storeFile = file(keystoreFile)
                storeType = "pkcs12"
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = "flightontime"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("stable") ?: signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

// Copia os arquivos do Web App (pasta public/ do repositório) para src/main/assets antes do build
val syncWebAssets by tasks.registering(Copy::class) {
    val webRoot = rootProject.projectDir.parentFile.resolve("public")
    from(webRoot) {
        include(
            "index.html",
            "styles.css",
            "js/**",
            "manifest.json",
            "sw.js",
            "icon.svg",
            "logo-sylva.png"
        )
    }
    into(layout.projectDirectory.dir("src/main/assets"))
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")

    testImplementation("junit:junit:4.13.2")
}
