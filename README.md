# PiDentalClinic

The v0.1 Android foundation opens a Vietnamese Material 3 home screen. This clinic management product does not replace an official EMR. Authentication, clinic workflows and database changes are outside v0.1. Web and iOS remain future phases.

## Run on Android

Use the installed stable Flutter SDK (tested with Flutter 3.50.4, Dart 3.14.4), Android SDK and JDK 17. Start an Android emulator or connect a phone with USB debugging enabled. Run from the repository root and replace `ANDROID_DEVICE_ID` with the Android ID listed by Flutter.

```sh
flutter doctor
flutter pub get
flutter devices
flutter run -d ANDROID_DEVICE_ID
```

The default launch needs no credentials. Expect **Nha khoa Pi** and a Vietnamese offline notice. No backend request is made.

## Architecture transition

The [target design](docs/ARCHITECTURE.md) preserves Flutter at the root and now includes a [Docker-compatible NestJS backend](backend/README.md) in `backend/`. Flutter will call an OpenAPI-described REST API. Prisma will connect to Neon PostgreSQL in development and Cloud SQL PostgreSQL in production. Firebase Authentication is planned for v0.2.0.

**Flutter remains at v0.1.** It includes the previous Supabase dependency and configuration template. Leave the template empty. The offline notice is expected. [v0.1.1](docs/releases/v0.1.1.md) will replace these settings with a public API origin. No backend or Firebase configuration is needed to run the current shell. Never embed server credentials in Flutter.

## Backend foundation (v0.1.1, partial)

From the repository root with Node 24.11+ LTS or Node 26, run the following in a separate terminal.

```sh
cd backend
npm ci --ignore-scripts
npm run build
npm start
```

Check [health](http://localhost:8080/api/v1/health), [database readiness](http://localhost:8080/api/v1/health/ready) and [development Swagger](http://localhost:8080/api/docs). See the [backend guide](backend/README.md) for PostgreSQL, testing and Docker. Flutter integration remains pending.

## Current v0.1 layout

- `lib/main.dart` initializes time zone data and Riverpod. `lib/app/` owns the GoRouter root route, Material 3 theme and Vietnamese localization.
- `lib/features/home/presentation/` contains the placeholder screen.
- `lib/core/` contains public settings, a lazy Supabase client provider, whole VND formatting and Asia/Ho_Chi_Minh date conversion.
- `test/` covers formatting, configuration and the localized home route.

## Verify

```sh
flutter pub get
dart format lib test
flutter analyze
flutter test
flutter build apk --debug
```

The debug APK path is `build/app/outputs/flutter-apk/app-debug.apk`. The development application ID is `vn.pidental.pi_dental_clinic`. Keep `pubspec.lock` with the project for reproducible dependency resolution.

## Documentation

- [Project instructions](AGENTS.md), [requirements and decisions](docs/REQUIREMENTS.md) and [business rules](docs/BUSINESS_RULES.md)
- [Architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [permissions](docs/PERMISSIONS.md) and [security](docs/SECURITY.md)
- [Ordered Android release specifications](docs/ROADMAP.md), [progress](PROGRESS.md) and [changelog](CHANGELOG.md)
