import 'package:material_ui/material_ui.dart';

abstract final class PiBrand {
  static const blue = Color(0xFF1268B3);
  static const navy = Color(0xFF102B4E);
  static const mint = Color(0xFF66CAD8);
  static const sky = Color(0xFFC8E9EF);
  static const canvas = Color(0xFFF4F8FC);
  static const muted = Color(0xFF52677D);
  static const line = Color(0xFF71859A);
  static const error = Color(0xFF992924);
  static const control = 48.0;
  static const gap = 8.0;
  static const listGap = 12.0;
  static const inset = 16.0;
  static const radius = BorderRadius.all(Radius.circular(8));

  static ThemeData theme() {
    final scheme = ColorScheme.fromSeed(seedColor: blue).copyWith(
      primary: blue,
      onPrimary: Colors.white,
      primaryContainer: sky,
      onPrimaryContainer: navy,
      secondary: blue,
      onSecondary: Colors.white,
      secondaryContainer: sky,
      onSecondaryContainer: navy,
      tertiary: mint,
      onTertiary: navy,
      surface: Colors.white,
      onSurface: navy,
      surfaceContainerLow: Colors.white,
      surfaceContainerHighest: canvas,
      onSurfaceVariant: muted,
      outline: line,
      outlineVariant: const Color(0xFFDBE6EF),
      inverseSurface: navy,
      onInverseSurface: Colors.white,
      inversePrimary: mint,
      error: error,
      onError: Colors.white,
    );
    final base = ThemeData(useMaterial3: true, colorScheme: scheme);
    final type = base.textTheme.apply(bodyColor: navy, displayColor: navy);
    const heading = TextStyle(
      color: navy,
      fontSize: 28,
      height: 36 / 28,
      fontWeight: FontWeight.bold,
    );
    const title = TextStyle(
      fontSize: 20,
      height: 1.4,
      fontWeight: FontWeight.w600,
    );
    const action = TextStyle(
      fontSize: 16,
      height: 1.5,
      fontWeight: FontWeight.w600,
    );
    const border = OutlineInputBorder(
      borderRadius: radius,
      borderSide: BorderSide(color: line),
    );
    const shape = RoundedRectangleBorder(borderRadius: radius);
    const button = ButtonStyle(
      minimumSize: WidgetStatePropertyAll(Size.square(control)),
      shape: WidgetStatePropertyAll(shape),
      textStyle: WidgetStatePropertyAll(action),
      padding: WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: inset, vertical: gap),
      ),
    );
    return base.copyWith(
      scaffoldBackgroundColor: Colors.transparent,
      focusColor: sky,
      textTheme: type.copyWith(
        headlineLarge: heading,
        headlineMedium: heading,
        titleLarge: title.copyWith(color: navy),
        titleMedium: action.copyWith(color: navy),
        bodyLarge: const TextStyle(color: navy, fontSize: 16, height: 1.5),
        labelLarge: const TextStyle(
          color: navy,
          fontSize: 14,
          height: 20 / 14,
          fontWeight: FontWeight.w600,
        ),
      ),
      appBarTheme: const AppBarThemeData(
        backgroundColor: Colors.white,
        foregroundColor: navy,
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 1,
        titleTextStyle: TextStyle(
          color: navy,
          fontSize: 20,
          fontWeight: FontWeight.w600,
        ),
        iconTheme: IconThemeData(color: blue),
      ),
      filledButtonTheme: const FilledButtonThemeData(style: button),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: button.copyWith(elevation: const WidgetStatePropertyAll(1)),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: button.copyWith(
          backgroundColor: const WidgetStatePropertyAll(Colors.white),
        ),
      ),
      textButtonTheme: const TextButtonThemeData(style: button),
      iconButtonTheme: const IconButtonThemeData(
        style: ButtonStyle(
          minimumSize: WidgetStatePropertyAll(Size.square(control)),
        ),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: Colors.white,
        border: border,
        enabledBorder: border,
        contentPadding: const EdgeInsets.all(inset),
        focusedBorder: border.copyWith(
          borderSide: const BorderSide(color: blue, width: 3),
        ),
        errorBorder: border.copyWith(
          borderSide: const BorderSide(color: error),
        ),
        focusedErrorBorder: border.copyWith(
          borderSide: const BorderSide(color: error, width: 3),
        ),
        errorMaxLines: 4,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: scheme.outlineVariant),
        ),
      ),
      listTileTheme: const ListTileThemeData(
        iconColor: blue,
        selectedColor: navy,
        selectedTileColor: sky,
        minTileHeight: 56,
        shape: shape,
      ),
      chipTheme: const ChipThemeData(
        selectedColor: sky,
        secondarySelectedColor: sky,
        backgroundColor: Colors.white,
        checkmarkColor: navy,
        shape: shape,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(inset),
        ),
      ),
      snackBarTheme: const SnackBarThemeData(
        backgroundColor: navy,
        actionTextColor: mint,
        contentTextStyle: TextStyle(color: Colors.white, fontSize: 16),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: blue,
        linearTrackColor: sky,
      ),
      dividerTheme: DividerThemeData(color: scheme.outlineVariant),
    );
  }
}
