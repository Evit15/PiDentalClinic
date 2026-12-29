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

## Optional development settings

Copy [the empty template](config/development.example.json) to the ignored file `config/development.json`. For an isolated development project only, supply its HTTPS origin as `SUPABASE_URL` and public `sb_publishable_` key as `SUPABASE_PUBLISHABLE_KEY`. Rebuild after changing values.

```sh
cp config/development.example.json config/development.json
# Edit the local copy before running with settings.
flutter run -d ANDROID_DEVICE_ID --dart-define-from-file=config/development.json
```

Compile-time values can be extracted from the app. Never pass a service-role key, private credential or patient data. The home screen checks syntax only. It does not verify connectivity. Missing or invalid values leave the client disabled without displaying the values.

## Layout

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
