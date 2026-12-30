import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/auth_repository.dart';
import '../../auth/session.dart';
import '../../roles/roles.dart';
import '../domain/catalog.dart';

final serviceRepositoryProvider = Provider.autoDispose
    .family<ServiceRepository, String>(
      (ref, id) => RestServices(ref.watch(repositoryProvider), id),
    );

typedef CatalogPage<T> = ({List<T> items, bool more});

abstract interface class ServiceRepository {
  Future<CatalogPage<CatalogItem>> list(
    bool groups,
    int page, {
    String search = '',
    String? category,
    bool archived = false,
  });
  Future<List<ServiceCategory>> choices();
  Future<CatalogItem> fetch(bool groups, String id);
  Future<CatalogItem> save(bool groups, String? id, Json fields);
  Future<CatalogItem> toggle(CatalogItem row);
  Future<CatalogPage<Json>> history(CatalogItem row, int page, bool audit);
}

class RestServices implements ServiceRepository {
  RestServices(this.auth, this.clinic);
  final AuthRepository auth;
  final String clinic;
  String path(bool groups) =>
      'clinics/$clinic/${groups ? 'service-categories' : 'services'}';
  Future<Json> send(String method, String url, [Json? data]) async =>
      await auth.request(method, url, data) as Json;
  CatalogItem parse(bool groups, Json row) =>
      groups ? ServiceCategory(row) : Service(row);
  @override
  Future<CatalogPage<CatalogItem>> list(
    bool groups,
    int page, {
    String search = '',
    String? category,
    bool archived = false,
  }) async {
    final url = Uri(
      path: path(groups),
      queryParameters: {
        'page': '$page',
        'search': search,
        if (category != null && !groups) 'categoryId': category,
        if (archived) 'status': 'ARCHIVED',
      },
    );
    final data = await send('GET', url.toString());
    return (
      items: [for (final Json r in data['items']) parse(groups, r)],
      more: data['hasMore'] as bool,
    );
  }

  @override
  Future<List<ServiceCategory>> choices() async {
    final rows = <ServiceCategory>[];
    for (int i = 1; ; i++) {
      final result = await list(true, i);
      rows.addAll(result.items.cast<ServiceCategory>());
      if (!result.more) return rows;
    }
  }

  @override
  Future<CatalogItem> fetch(bool groups, String id) async =>
      parse(groups, await send('GET', '${path(groups)}/$id'));
  @override
  Future<CatalogItem> save(bool groups, String? id, Json fields) async => parse(
    groups,
    await send(
      id == null ? 'POST' : 'PATCH',
      path(groups) + (id == null ? '' : '/$id'),
      fields,
    ),
  );
  @override
  Future<CatalogItem> toggle(CatalogItem row) async {
    final groups = row is ServiceCategory;
    return parse(
      groups,
      await send(
        'POST',
        '${path(groups)}/${row.id}/${row.archived ? 'restore' : 'archive'}',
        {'version': row.version},
      ),
    );
  }

  @override
  Future<CatalogPage<Json>> history(
    CatalogItem row,
    int page,
    bool audit,
  ) async {
    final data = await send(
      'GET',
      '${path(row is ServiceCategory)}/${row.id}/${audit ? 'audit-logs' : 'price-history'}?page=$page',
    );
    return (
      items: (data['items'] as List).cast<Json>(),
      more: data['hasMore'] as bool,
    );
  }
}
