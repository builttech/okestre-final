"""Release gate tests: corrupt inputs, drift and incomplete artifacts fail closed."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location('builder_release', Path(__file__).parents[1] / 'scripts/builder_release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ReleaseTests(unittest.TestCase):
    def test_pinned_source_is_intact_and_excludes_removed_features(self):
        lock = release.verify_pin()
        self.assertIn('package-lock.json', lock['files'])
        self.assertIn('LICENSE', lock['files'])
        for name in release.REMOVED_FEATURES:
            self.assertNotIn('src/' + name, lock['files'])
        self.assertFalse(any('/node_modules/' in n or Path(n).name.startswith('.env') for n in lock['files']))

    def test_archive_corruption_is_rejected_before_extraction(self):
        with tempfile.TemporaryDirectory() as tmp:
            pin = Path(tmp)
            (pin / 'source.zip').write_bytes(b'corrupted')
            release.write_json(pin / 'manifest.json', {'archiveSha256': 'expected'})
            with patch.object(release, 'PIN', pin), self.assertRaisesRegex(ValueError, 'differs'):
                release.extract(pin / 'extracted')
            self.assertFalse((pin / 'extracted').exists())

    def test_drift_during_build_blocks_sealing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            release.write_json(root / 'inputs.json', {'original': 'hash'})
            with patch.object(release, 'verify_pin', return_value={}), \
                 patch.object(release, 'adaptation_inputs', return_value={'changed': 'hash'}), \
                 self.assertRaisesRegex(ValueError, 'changed during'):
                release.seal(root, root, root / 'inputs.json')

    def test_artifact_change_removal_and_addition_are_detected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            artifact = root / 'editor.js'
            artifact.write_text('original')
            release.write_json(root / 'release-manifest.json', {'artifacts': release.inventory(root)})
            release.verify_release(root)
            artifact.write_text('changed')
            with self.assertRaises(ValueError): release.verify_release(root)
            artifact.unlink()
            with self.assertRaises(ValueError): release.verify_release(root)
            artifact.write_text('original')
            (root / 'unexpected.js').write_text('extra')
            with self.assertRaises(ValueError): release.verify_release(root)

    def test_missing_source_cannot_be_sealed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stage = root / 'stage'; stage.mkdir()
            (stage / 'package.json').write_text('{}')
            release.write_json(root / 'inputs.json', {})
            with zipfile.ZipFile(root / 'builder-source.zip', 'w'): pass
            with patch.object(release, 'verify_pin', return_value={}), \
                 patch.object(release, 'adaptation_inputs', return_value={}), \
                 self.assertRaisesRegex(ValueError, 'inventory'):
                release.seal(root, stage, root / 'inputs.json')

    def test_removed_feature_in_archive_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stage = root / 'stage'
            feature = 'src/' + release.REMOVED_FEATURES[0]
            (stage / feature).parent.mkdir(parents=True)
            (stage / feature).write_text('removed implementation')
            release.write_json(root / 'inputs.json', {})
            with zipfile.ZipFile(root / 'builder-source.zip', 'w') as z:
                z.write(stage / feature, feature)
            with patch.object(release, 'verify_pin', return_value={}), \
                 patch.object(release, 'adaptation_inputs', return_value={}), \
                 self.assertRaisesRegex(ValueError, 'Removed feature'):
                release.seal(root, stage, root / 'inputs.json')

    def test_removed_control_in_compiled_bundle_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stage = root / 'stage'; stage.mkdir()
            (stage / 'package.json').write_text('{}')
            for surface in ('editor', 'canvas', 'preview'):
                (root / surface).mkdir()
                (root / surface / 'index.html').write_text('<html></html>')
            (root / 'editor/app.js').write_text('data-structured-repeater')
            release.write_json(root / 'inputs.json', {})
            with zipfile.ZipFile(root / 'builder-source.zip', 'w') as z:
                z.write(stage / 'package.json', 'package.json')
            with patch.object(release, 'verify_pin', return_value={}), \
                 patch.object(release, 'adaptation_inputs', return_value={}), \
                 self.assertRaisesRegex(ValueError, 'Removed structured editor'):
                release.seal(root, stage, root / 'inputs.json')

    def test_contract_matches_user_scope(self):
        contract = json.loads((release.ROOT / 'docs/builder-production-contract.json').read_text(encoding='utf-8'))
        self.assertFalse(contract['productionCertified'])
        self.assertEqual(sum(map(len, contract['deliverables'].values())), 18)
        self.assertFalse(any(c['id'] == 'structured' for c in contract['capabilities']))
        self.assertTrue(any('Grupo/Repetidor' in c for c in contract['excluded']))

    def test_repaired_lock_preserves_direct_dependency_contract(self):
        with zipfile.ZipFile(release.PIN / 'source.zip') as z:
            package = json.loads(z.read('package.json'))
        lock = json.loads((release.ROOT / 'builder/dependencies/package-lock.json').read_text())
        for field in ('dependencies', 'devDependencies'):
            self.assertEqual(package[field], lock['packages'][''][field])


if __name__ == '__main__':
    unittest.main()
