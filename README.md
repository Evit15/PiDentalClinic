# PiDentalClinic

v0.1.1 connects the Vietnamese Flutter Android shell to the [NestJS backend](backend/README.md) for development diagnostics. This clinic management product does not replace an official EMR. Authentication, clinic workflows, Web and iOS remain future work.

## Run the backend

Use Node 24.11+ LTS or Node 26. Keep PostgreSQL credentials only in the ignored backend/.env or server environment. See [backend configuration](backend/README.md) for separate runtime and migration settings. From the repository root in a dedicated terminal run

```sh
cd backend
npm ci --ignore-scripts
npm run build
PORT=8080 npm start
```

Verify [liveness](http://127.0.0.1:8080/api/v1/health) and [database readiness](http://127.0.0.1:8080/api/v1/health/ready). Expect 200 with ok and ready respectively. Without database settings the development API still starts but readiness returns 503.

## Run Flutter on an Android emulator

Place the Firebase Android configuration for `vn.pidental.pi_dental_clinic` at `android/app/google-services.json` before building. This local file is ignored by Git. Google Services and the Firebase BoM initialize the native default app without Analytics or Authentication.

Use the installed Flutter SDK, Android SDK and JDK 17. Launch a standard Android emulator and replace ANDROID_DEVICE_ID with its ID. Run from the repository root in a second terminal.

```sh
flutter pub get
flutter devices
flutter run -d ANDROID_DEVICE_ID --dart-define-from-file=config/development.example.json
```

The template contains only the API origin http://10.0.2.2:8080, which reaches the host from the emulator. For local overrides copy it to ignored config/development.json. Never pass backend/.env to Flutter. The debug build allows HTTP only for 10.0.2.2. Use an HTTPS origin for other hosts. Profile and release builds require HTTPS and omit the connectivity panel.

Debug checks liveness first (4 seconds), then readiness (12 seconds). Missing configuration or an unreachable API leaves the shell usable offline. A reachable API with failed readiness has a separate message. Use **Kiểm tra lại** after restarting the API. No polling runs in the background.

## Verify Android

With both backend checks passing, run

```sh
dart format lib test integration_test
flutter analyze
flutter test
flutter test integration_test/backend_test.dart -d ANDROID_DEVICE_ID --dart-define-from-file=config/development.example.json
flutter build apk --debug --dart-define-from-file=config/development.example.json
```

The debug APK is at `build/app/outputs/flutter-apk/app-debug.apk`. The development application ID is `vn.pidental.pi_dental_clinic`. Release-mode checks use the existing development signing configuration. Distribution signing is deferred.

## Documentation

- [Project instructions](AGENTS.md), [requirements and decisions](docs/REQUIREMENTS.md) and [business rules](docs/BUSINESS_RULES.md)
- [Architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [permissions](docs/PERMISSIONS.md) and [security](docs/SECURITY.md)
- [Ordered Android release specifications](docs/ROADMAP.md), [progress](PROGRESS.md) and [changelog](CHANGELOG.md)
