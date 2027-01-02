"""One entry per registered route, distinct embedded view and dialog call site."""
from pathlib import Path
import re
from . import ROOT, dialog_id

STAFF = 'Admin / Doctor / Receptionist'
ALL = STAFF + ' / Assistant / Patient'
ROLES = {
    '/login':'Guest', '/members':'Admin', '/members/:id':'Admin', '/audit':'Admin',
    '/my-appointments':'Patient', '/book':'Patient', '/personal':'Patient',
    '/reviews':'Admin / Receptionist', '/billing':'Admin / Receptionist',
    '/appointments':STAFF, '/services':STAFF, '/patients':STAFF, '/reports':STAFF,
    '/schedule':STAFF, '/clinical':'Doctor', '/history':STAFF,
}
FAMILIES = dict(appointments='/appointments', doctor_schedule='/schedule', reports='/reports',
    roles='/members', notifications='/notifications', patients='/patients', clinical='/clinical',
    patient_access='/personal', services='/services',billing='/billing')
PANELS = dict(PatientForm='/patients',CatalogForm='/services',PlanEditor='/clinical',
    _Item='/clinical', History='/history',Plans='/clinical',DailyDashboard='/appointments',
    ProcedureEditor='/clinical',LinkForm='/personal',Review='/reviews',_Preview='/reports',
    ToothChart='/clinical',FinancePanel='/billing')
VIEWS = {
    'schedule':'list week day preview audit'.split(),
    'billing':'list patient invoice history audit action retry'.split(),
    'clinical':'draft signed procedure history plans'.split(),
    'appointments':['Ngày','Tuần','Trong ngày','Đặt lịch','Đến trực tiếp','Khách đến','Nhật ký','detail'],
    'reports':'operations personal management finance outstanding doctors services preview'.split(),
    'patients':'list detail editor history grants'.split(), 'access':'list detail history'.split(),
    'members':'list detail editor'.split(), 'services':'list detail editor history prices'.split(),
    'categories':'list detail editor history'.split(), 'inbox':['list'],
}
NAMES = dict(_Item='Plan item',_Preview='Share preview',ToothChart='Odontogram',
             PatientForm='Patient editor',CatalogForm='Service editor')
WEB = ROOT / 'admin-web/src'
FEATURES = ROOT / 'lib/features'


def inventory():
    result = {}
    def add(key, platform, name, route, role, file, kind='screen'):
        if key in result:
            raise ValueError('Duplicate screen '+key)
        result[key] = dict(platform=platform, name=name, route=route, role=role,
                           source=str(file.relative_to(ROOT)), kind=kind, observations=[])
    router = ROOT/'lib/app/clinic_app.dart'
    src = router.read_text()
    routes = re.findall(r"""path: ['"](/[^'"]*)['"]""", src)
    for group in re.findall(r'for \(final path in \[([^\]]+)\]',src):
        routes.extend(re.findall("'([^']+)'",group))
    for path in routes:
        add('a'+path,'Android',path.strip('/') or 'Home',path,ROLES.get(path,ALL),router)
    for file in sorted(FEATURES.rglob('*.dart')):
        text = file.read_text()
        family = file.relative_to(FEATURES).parts[0]
        path = FAMILIES.get(family,'/')
        if file.name == 'settings.dart': path='/notification-settings'
        for name in re.findall(r'class (\w+) extends \w*Widget\b',text):
            if name in PANELS and name != 'History':
                route = PANELS[name]
                add('p:'+name,'Android',NAMES.get(name,name),route,ROLES[route],file,'panel')
        for enum,body in re.findall(r'enum (_View|_Step|Section)\s*\{([^}]+)\}',text):
            for name in re.findall(r'(?:^|,)\s*([A-Za-z]+)',body.split(';')[0]):
                route = '/appointments' if enum=='_Step' else path
                add(route+':'+name,'Android',family+' · '+name,route,
                    STAFF+' / Patient' if enum=='_Step' else ROLES[route],file,'panel')
        for m in re.finditer(r'\b(AlertDialog|SimpleDialog|showDateRangePicker|showDatePicker|showTimePicker)\(', text):
            key = dialog_id(file,text,m.start())
            line = key.split('-')[-1]
            add(key,'Android',family+' · '+m[1]+' L'+line,path,ROLES.get(path,ALL),file,'dialog')
    for file, token in [('main.tsx','const labels:'),('domain.ts','const sections =')]:
        source = WEB/file
        body = source.read_text().split(token,1)[1].split('};',1)[0]
        for key,label in re.findall(r'^  (\w+): "([^"]+)"',body,re.M):
            role = ('Admin' if key in ('members','list','invite','audit','policy') else
                    'Admin / Receptionist' if key in ('access','billing') else
                    STAFF if key in VIEWS else 'Staff / Guest')
            if key not in VIEWS:
                add('w:'+key,'Web',label,'/admin · '+key,role,source)
    for area, panels in VIEWS.items():
        file = WEB/({'inbox':'dashboard','reports':'dashboard'}.get(area,area)+'.tsx')
        if not file.exists(): file=WEB/'workspace.tsx'
        for variant in panels:
            role = ('Admin' if area=='members' or variant=='Nhật ký' else
                    'Admin / Receptionist' if area in ('billing','access') or variant in ('Đặt lịch','Đến trực tiếp','Khách đến','grants') else
                    'Doctor' if area=='clinical' or variant=='personal' else
                    'Admin' if area=='reports' and variant not in ('operations','preview') else STAFF)
            add('w:'+area+':'+variant,'Web',area+' · '+variant,'/admin · '+area,role,file,'panel')
    for file in sorted(WEB.glob('*.tsx')):
        text=file.read_text()
        for m in re.finditer(r'\bconfirm\(',text):
            line=text.count('\n',0,m.start())+1
            add('confirm:'+file.stem+':'+str(line),'Web',file.stem+' · confirm L'+str(line),
                '/admin · '+file.stem, STAFF,file,'dialog')
    return result
