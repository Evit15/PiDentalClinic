import '../../roles/roles.dart';

extension CatalogAccess on Access {
  bool get catalog =>
      clinic != null &&
      const {
        Role.admin,
        Role.doctor,
        Role.assistant,
        Role.receptionist,
      }.contains(role);
  bool get editCatalog => catalog && (admin || role == Role.doctor);
}

int? parsePrice(String? value) =>
    value != null && RegExp(r'^(0|[1-9]\d{0,11})$').hasMatch(value)
    ? int.parse(value)
    : null;
int _price(Json row, String key) {
  final price = parsePrice(row[key] as String?);
  if (row['currency'] != 'VND' || price == null) throw const FormatException();
  return price;
}

class CatalogItem {
  CatalogItem(Json row)
    : id = row['id'],
      name = row['name'],
      description = row['description'],
      version = row['version'],
      archived = row['status'] == 'ARCHIVED';
  final String id, name;
  final String? description;
  final int version;
  final bool archived;
  String get status => archived ? 'Đã lưu trữ' : 'Đang hoạt động';
}

class ServiceCategory extends CatalogItem {
  ServiceCategory(super.row) : sortOrder = row['sortOrder'];
  final int sortOrder;
}

class Service extends CatalogItem {
  Service(super.row)
    : code = row['serviceCode'],
      categoryId = row['categoryId'],
      categoryName = row['categoryName'],
      price = _price(row, 'currentPrice'),
      minutes = row['estimatedDurationMinutes'];
  final String code, categoryId, categoryName;
  final int price;
  final int? minutes;
}

class ServicePriceHistory {
  ServicePriceHistory(Json row)
    : previous = row['previousPrice'] == null
          ? null
          : _price(row, 'previousPrice'),
      price = _price(row, 'newPrice'),
      actor = row['changedBy'],
      time = DateTime.parse(row['changedAt']);
  final int? previous;
  final int price;
  final String actor;
  final DateTime time;
}
