"""Native Anki packages through the official backend; only temporary collections."""
import base64
import hashlib
import json
import os
import re
import sys
import tempfile
import zipfile
from pathlib import Path
from anki.collection import Collection, ExportAnkiPackageOptions, ImportAnkiPackageRequest, ImportAnkiPackageOptions
from anki.utils import base91

MAX_MEDIA = 50_000_000

def export_package(col, payload, output):
    basic = col.models.new('LeetAnki Basic')
    for name in ['Front', 'Back', 'Source', 'LeetAnkiData']:
        col.models.add_field(basic, col.models.new_field(name))
    template = col.models.new_template('Card')
    template['qfmt'] = '{{Front}}'
    template['afmt'] = '{{FrontSide}}<hr id=answer>{{Back}}{{#Source}}<p><a href="{{Source}}">Open source</a></p>{{/Source}}'
    col.models.add_template(basic, template)
    basic['id'] = 1750000000001
    basic['css'] = '.card { font-family: Arial; font-size: 20px; text-align: left; } img { max-width: 100%; }'
    col.models.update(basic, preserve_usn=True)
    import copy
    cloze = copy.deepcopy(col.models.by_name('Cloze'))
    cloze['id'] = 1750000000002
    cloze['name'] = 'LeetAnki Cloze'
    for name in ['Source', 'LeetAnkiData']:
        col.models.add_field(cloze, col.models.new_field(name))
    cloze['tmpls'][0]['afmt'] += '{{#Source}}<p><a href="{{Source}}">Open source</a></p>{{/Source}}'
    col.models.update(cloze, preserve_usn=True)
    for media in payload.get('media', []):
        data = base64.b64decode(media['bytes'], validate=True)
        col.media.write_data(media['name'], data)
    for item in payload['cards']:
        model = cloze if item.get('cloze') else basic
        note = col.new_note(model)
        if item.get('cloze'):
            note['Text'], note['Back Extra'] = item['front'], item['back']
        else:
            note['Front'], note['Back'] = item['front'], item['back']
        note['Source'], note['LeetAnkiData'] = item.get('source', ''), base64.b64encode(json.dumps(item['appData']).encode()).decode()
        note.guid = base91(int.from_bytes(hashlib.sha256(item['id'].encode()).digest()[:8], 'big'))
        note.tags = item['tags']
        col.add_note(note, col.decks.id(item['deck']))
    col.export_anki_package(out_path=output, options=ExportAnkiPackageOptions(with_media=True, with_scheduling=False, with_deck_configs=False, legacy=False), limit=None)
    return {'cards': len(payload['cards'])}

def import_package(col, path):
    # Check the outer archive before asking the backend to unpack its collection/media.
    with zipfile.ZipFile(path) as archive:
        if len(archive.infolist()) > 5000 or sum(x.file_size for x in archive.infolist()) > 200_000_000:
            raise ValueError('Package exceeds the 200 MB unpacked limit or has too many files.')
    col.import_anki_package(ImportAnkiPackageRequest(package_path=path, options=ImportAnkiPackageOptions(with_scheduling=False, with_deck_configs=False)))
    ids = col.find_cards('')
    if len(ids) > 1000:
        raise ValueError('Import up to 1,000 cards per package. Export a smaller deck from Anki.')
    cards = []
    for card_id in ids:
        card = col.get_card(card_id)
        note = card.note()
        model = note.note_type()
        fields = dict(note.items())
        app = None
        identity = None
        if fields.get('LeetAnkiData'):
            try:
                candidate = json.loads(base64.b64decode(fields['LeetAnkiData'], validate=True))
                if card.ord == 0 and isinstance(candidate, dict):
                    identity = {'id': candidate.get('id'), 'cloze': candidate.get('presentation', {}).get('cloze')}
                front = fields.get('Text', '') if model['type'] == 1 else fields.get('Front', '')
                back = fields.get('Back Extra', '') if model['type'] == 1 else fields.get('Back', '')
                if candidate.get('front') == front and candidate.get('back') == back:
                    app = candidate
            except (ValueError, TypeError, AttributeError):
                pass
        native_cloze = model['type'] == 1 and model['name'] != 'Image Occlusion'
        if native_cloze:
            front, back = note.fields[0], note.fields[1] if len(note.fields) > 1 else ''
        elif model['name'] == 'LeetAnki Basic':
            front, back = fields.get('Front', ''), fields.get('Back', '')
        else:
            front, back = card.question(), card.answer()
            # Standard Anki answers repeat FrontSide before the answer divider.
            back = re.split(r'<hr\b[^>]*\bid\s*=\s*[\"\']?answer[\"\']?[^>]*>', back, maxsplit=1, flags=re.I)[-1]
        cards.append({'id': f'anki:{note.guid}:{card.ord}', 'front': front, 'back': back, 'deck': col.decks.name(card.did), 'tags': note.tags,
                      'cloze': card.ord + 1 if native_cloze else None, 'source': fields.get('Source', '') if re.match(r'^https?://', fields.get('Source', '')) else '', 'appData': app, 'appIdentity': identity, 'model': model['name']})
    media = []
    total = 0
    for file in Path(col.media.dir()).iterdir():
        if not file.is_file() or file.name.startswith('_'):
            continue
        total += file.stat().st_size
        if total > MAX_MEDIA or len(media) >= 2000:
            raise ValueError('Media exceeds 50 MB or 2,000 files.')
        media.append({'name': file.name, 'bytes': base64.b64encode(file.read_bytes()).decode()})
    return {'cards': cards, 'media': media}

def main():
    command, input_path, output_path = sys.argv[1:4]
    with tempfile.TemporaryDirectory(prefix='leetanki-engine-') as directory:
        col = Collection(os.path.join(directory, 'collection.anki2'))
        try:
            result = export_package(col, json.loads(Path(input_path).read_text()), output_path) if command == 'export' else import_package(col, input_path)
            if command == 'import':
                Path(output_path).write_text(json.dumps(result))
        finally:
            col.close()

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
