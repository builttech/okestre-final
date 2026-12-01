"""Exercise Avatar in the actual packaged editor, using an isolated local project."""
import base64
import json
import re
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT = Path(__file__).resolve().parents[1]
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ZkAAAAASUVORK5CYII=")
PHOTO = "data:image/png;base64," + base64.b64encode(PNG).decode()

def test_avatar_upload_and_reload(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page(viewport={'width': 1500, 'height': 950})
            page.on('pageerror', lambda error: print('browser error:', str(error)[:500]))
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            origin = ready['origin']
            base = origin+'/api/local/projects'
            project_id = page.request.get(base).json()['projects'][0]['id']
            project_url = base+'/'+project_id
            # Preserve the actual starter envelope and install the untouched native template.
            for _ in range(100):
                record = page.request.get(project_url).json()
                if record.get('project') and record['project'].get('files', {}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            assert record.get('project'), 'Starter project did not save'
            project = record['project']
            files = project['files']
            source = (ROOT/'builder/Avatar.ts').read_text(encoding='utf-8')
            avatar = json.loads(re.search(r'export const AVATAR_COMPONENT = (.*);',source).group(1))
            files['components/Avatar.tsx'] = avatar
            files['app/page.client.tsx'] = """'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import Avatar from '@/components/Avatar';
export default function Page(){return <div data-id="avatar-test-root" data-name="Frame" style={{width:'800px',minHeight:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}>
<Avatar data-id="avatar-test" data-name="Avatar" name="Ana Silva" style={{width:'72px',height:'72px'}}/>
</div>;}
"""
            page.goto('about:blank')
            record = page.request.get(project_url).json()
            response = page.request.post(project_url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(origin+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            def avatar_frame():
                for frame in page.frames:
                    if frame.locator('[data-avatar-face]').count():
                        return frame
                return None
            def wait_avatar():
                for _ in range(120):
                    frame = avatar_frame()
                    if frame:
                        return frame
                    page.wait_for_timeout(250)
                raise AssertionError('Avatar was not rendered in canvas')
            frame = wait_avatar()
            face=frame.locator('[data-avatar-face]').first
            expect(face).to_contain_text('AS')
            box=face.bounding_box()
            assert box and abs(box['width']-box['height'])<2 and box['width']>25, box
            page.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
            choose=page.get_by_role('button',name='Choose image',exact=True)
            expect(choose).to_be_visible(timeout=20000)
            choose.click()
            modal=page.locator('[data-modal-root]').filter(has_text='Media')
            expect(modal).to_be_visible(timeout=15000)
            modal.locator('input[type=file]').set_input_files({'name':'avatar.png','mimeType':'image/png','buffer':PNG})
            expect(modal).not_to_be_visible(timeout=20000)
            photo=frame.locator('[data-avatar-photo]').first
            expect(photo).to_have_attribute('src',PHOTO,timeout=20000)
            expect(photo).to_have_css('opacity','1',timeout=20000)
            for _ in range(100):
                stored=page.request.get(project_url).json()
                if PHOTO in stored['project']['files']['app/page.client.tsx']:
                    break
                page.wait_for_timeout(200)
            assert PHOTO in stored['project']['files']['app/page.client.tsx'], 'Image not saved in local project'
            page.reload()
            frame=wait_avatar()
            photo=frame.locator('[data-avatar-photo]').first
            expect(photo).to_have_css('opacity','1',timeout=20000)
            box=frame.locator('[data-avatar-face]').first.bounding_box()
            page.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
            remove=page.get_by_role('button',name='Remove image',exact=True)
            expect(remove).to_be_visible(timeout=20000)
            remove.click()
            expect(frame.locator('[data-avatar-photo]')).to_have_count(0,timeout=20000)
            expect(frame.locator('[data-avatar-face]').first).to_contain_text('AS')
            browser.close()
    finally:
        manager.close()
