"""Rasterize a self-contained Studio SVG in an isolated, offline browser document."""
import base64
import json
import sys
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright
from observe import browser_for


class DisplayRaster:
    def __init__(self, browser):
        self.context=browser.new_context(device_scale_factor=1,java_script_enabled=False,offline=True)
        self.page=self.context.new_page()
        self.page.route('**/*',self._resource)
        self.size=None
        self.xml=None

    def _resource(self,route):
        if route.request.url=='http://studio-frame.invalid/pose.svg' and route.request.resource_type=='document':
            route.fulfill(content_type='image/svg+xml; charset=utf-8',body=self.xml,
                          headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"})
        else:route.abort()

    def png(self, xml):
        root=ET.fromstring(xml)
        if root.tag!='{http://www.w3.org/2000/svg}svg':
            raise ValueError('需要独立 SVG 画面')
        w,h=(int(root.attrib[k]) for k in ('width','height'))
        if not (0<w<=16384 and 0<h<=16384 and w*h<=67108864):
            raise ValueError('导出画幅无效')
        if self.size!=(w,h):
            self.page.set_viewport_size({'width':w,'height':h});self.size=(w,h)
        # A normal document also handles authored SVGs larger than Chromium's navigation URL limit.
        self.xml=xml
        try:
            self.page.goto('http://studio-frame.invalid/pose.svg',wait_until='load')
            self.page.evaluate('document.fonts.ready')
            return self.page.screenshot(type='png',omit_background=True,animations='allow',scale='css')
        finally:self.xml=None

    def close(self):
        self.context.close()


def serve():
    with sync_playwright() as api,browser_for(api) as browser:
        raster=DisplayRaster(browser)
        try:
            for line in sys.stdin:
                try:answer={'png':base64.b64encode(raster.png(json.loads(line))).decode('ascii')}
                except Exception as exc:answer={'error':str(exc)[:1200]}
                print(json.dumps(answer),flush=True)
        finally:raster.close()


if __name__=='__main__':
    serve()
