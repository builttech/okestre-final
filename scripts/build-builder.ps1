param([string]$Destination = '')
$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$outputsRoot = [IO.Path]::GetFullPath((Join-Path $workspace 'outputs'))
$publishDestination = if ($Destination) { [IO.Path]::GetFullPath($Destination) } else { Join-Path $outputsRoot 'builder-visual' }
# Publication and backups must stay inside the workspace output directory.
if (-not $publishDestination.StartsWith($outputsRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Destination must be inside workspace outputs.' }
$stage = Join-Path $outputsRoot ('builder-source-' + [guid]::NewGuid().ToString('N'))
$destination = Join-Path $outputsRoot ('builder-candidate-' + [guid]::NewGuid().ToString('N'))
& python (Join-Path $PSScriptRoot 'builder_release.py') extract $stage
if ($LASTEXITCODE -ne 0) { throw 'Frozen Builder source verification failed.' }
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$pin = Get-Content -LiteralPath (Join-Path $workspace 'builder/upstream/manifest.json') -Raw | ConvertFrom-Json
$npmVersion = (& npm --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $npmVersion -ne $pin.npmVersion) { throw "Use pinned npm $($pin.npmVersion); found $npmVersion" }
Copy-Item -LiteralPath (Join-Path $workspace 'builder/dependencies/package-lock.json') -Destination (Join-Path $stage 'package-lock.json') -Force
$inputManifest = Join-Path $stage 'build-inputs.json'
& python (Join-Path $PSScriptRoot 'builder_release.py') inputs $inputManifest
if ($LASTEXITCODE -ne 0) { throw 'Failed to record Builder inputs.' }
# Build a copy: never modify the user's Builder checkout or load its .env files.
# Overlay the Okestre Checkbox and preserve the exact upstream template for safe migration.
$componentDir = Join-Path $stage 'src/code/project/default-code-components'
Copy-Item -LiteralPath (Join-Path $componentDir 'Checkbox.ts') -Destination (Join-Path $componentDir 'Checkbox.previous.ts')
Copy-Item -LiteralPath (Join-Path $workspace 'builder/Checkbox.ts') -Destination (Join-Path $componentDir 'Checkbox.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/Choicebox.ts') -Destination (Join-Path $componentDir 'Choicebox.ts') -Force
Copy-Item -LiteralPath (Join-Path $componentDir 'Avatar.ts') -Destination (Join-Path $componentDir 'Avatar.previous.ts')
Copy-Item -LiteralPath (Join-Path $workspace 'builder/Avatar.ts') -Destination (Join-Path $componentDir 'Avatar.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/avatar.test.tsx') -Destination (Join-Path $stage 'src/code/project/avatar-okestre.test.tsx') -Force
Copy-Item -LiteralPath (Join-Path $componentDir 'Radio.ts') -Destination (Join-Path $componentDir 'Radio.previous.ts')
Copy-Item -LiteralPath (Join-Path $workspace 'builder/Radio.ts') -Destination (Join-Path $componentDir 'Radio.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/choicebox.test.tsx') -Destination (Join-Path $stage 'src/code/project/choicebox-okestre.test.tsx') -Force
Copy-Item -LiteralPath (Join-Path $componentDir 'ButtonElement.ts') -Destination (Join-Path $componentDir 'ButtonElement.previous.ts')
Copy-Item -LiteralPath (Join-Path $workspace 'builder/ButtonElement.ts') -Destination (Join-Path $componentDir 'ButtonElement.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/ButtonElement.v1.ts') -Destination (Join-Path $componentDir 'ButtonElement.v1.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/ButtonElement.v2.ts') -Destination (Join-Path $componentDir 'ButtonElement.v2.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/semantic-colors.ts') -Destination (Join-Path $stage 'src/code/project/semantic-colors.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/semantic-colors.test.ts') -Destination (Join-Path $stage 'src/code/project/semantic-colors.test.ts') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/buttons.test.tsx') -Destination (Join-Path $stage 'src/code/project/buttons-okestre.test.tsx') -Force
$projectFs = Join-Path $stage 'src/code/project/project-fs.ts'
$fsSource = [IO.File]::ReadAllText($projectFs)
$syncNeedle = 'export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {'
if ($fsSource.Split([string[]]@($syncNeedle),[StringSplitOptions]::None).Length -ne 2) { throw 'Contrato de sincronizacao de componentes mudou.' }
$syncBody = $syncNeedle + "`n  const oldCheckbox = fs.readFile('components/Checkbox.tsx');`n  if (oldCheckbox != null && (oldCheckbox === PREVIOUS_CHECKBOX_COMPONENT || oldCheckbox === legacyNativePresetTemplate('Checkbox'))) {`n    fs.writeFile('components/Checkbox.tsx', CHECKBOX_COMPONENT);`n  }"
$fsSource = "import { PREVIOUS_CHECKBOX_COMPONENT } from './default-code-components/Checkbox';`n" + $fsSource.Replace($syncNeedle,$syncBody)
[IO.File]::WriteAllText($projectFs,$fsSource)
Copy-Item -LiteralPath (Join-Path $workspace 'builder/checkbox.test.tsx') -Destination (Join-Path $stage 'src/code/project/checkbox-okestre.test.tsx') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'builder-vite-build.mjs') -Destination $stage
Copy-Item -LiteralPath (Join-Path $workspace 'builder/desktop-bridge.ts') -Destination (Join-Path $stage 'src/okestre-desktop-bridge.ts')
Copy-Item (Join-Path $workspace 'builder/source-export-worker.ts') (Join-Path $stage 'src/okestre-source-export-worker.ts')
Copy-Item (Join-Path $workspace 'builder/source-sync.mjs') (Join-Path $stage 'src/okestre-source-sync.mjs')
Copy-Item -LiteralPath (Join-Path $workspace 'builder/chrome.css') -Destination (Join-Path $stage 'src/okestre-chrome.css')
Add-Content -LiteralPath (Join-Path $stage 'src/main.tsx') -Value "`nimport './okestre-desktop-bridge';"
Copy-Item (Join-Path $workspace 'builder/native-agent.tsx') (Join-Path $stage 'src/okestre-native-agent.tsx')
Copy-Item (Join-Path $workspace 'builder/native-agent-client.ts') (Join-Path $stage 'src/okestre-native-agent-client.ts')
Copy-Item (Join-Path $workspace 'builder/ModelSelector.tsx') (Join-Path $stage 'src/editor/agent/ModelSelector.tsx') -Force
Set-Content (Join-Path $stage 'assistant.html') '<!doctype html><html><head><meta charset="UTF-8"><script>window.__OKESTRE_NATIVE__=true;</script></head><body><div id="root"></div><script type="module" src="/src/okestre-native-agent.tsx"></script></body></html>'
$storage = Join-Path $stage 'scripts/local-store.mjs'
$text = [IO.File]::ReadAllText($storage)
$needle = "new Set(['http://localhost:3333','http://127.0.0.1:3333'])"
if (-not $text.Contains($needle)) { throw 'A API de armazenamento do Builder mudou; revise o adaptador.' }
[IO.File]::WriteAllText($storage, $text.Replace($needle, "new Set(options.allowedOrigins || ['http://localhost:3333','http://127.0.0.1:3333'])"))
Push-Location $stage
try {
    & npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Frozen Builder dependency installation failed.' }
} finally { Pop-Location }
Push-Location $stage
try {
    & node (Join-Path $PSScriptRoot 'prepare-builder-padding.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o painel de padding.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/editor/controls/padding-editor.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao dos presets de padding.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-ai.mjs') $stage $destination
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar a ponte Codex.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-auto-size.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar dimensoes automaticas.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-buttons.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar botoes.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-semantic-colors.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar cores semanticas.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-choicebox.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Choicebox.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/focus-style.ts') -Destination (Join-Path $stage 'src/code/project/focus-style.ts') -Force
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/focus-style.test.tsx') -Destination (Join-Path $stage 'src/code/project/focus-style.test.tsx') -Force
    & node (Join-Path $PSScriptRoot 'prepare-builder-focus.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar focus dos componentes.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-avatar.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Avatar.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/SpinnerText.ts') -Destination (Join-Path $componentDir 'SpinnerText.ts') -Force
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/spinner-text.test.tsx') -Destination (Join-Path $stage 'src/code/project/spinner-text-okestre.test.tsx') -Force
    & node (Join-Path $PSScriptRoot 'prepare-builder-spinner-text.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Spinner Text.' }
    Copy-Item -LiteralPath (Join-Path $componentDir 'StarRating.ts') -Destination (Join-Path $componentDir 'StarRating.previous.ts')
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/StarRating.ts') -Destination (Join-Path $componentDir 'StarRating.ts') -Force
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/star-rating.test.tsx') -Destination (Join-Path $stage 'src/code/project/star-rating-okestre.test.tsx') -Force
    & node (Join-Path $PSScriptRoot 'prepare-builder-star-rating.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Star Rating.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-inputs.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar os presets nativos dos inputs.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-form-select.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Select do Custom Form.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/form-select.test.tsx') -Destination (Join-Path $stage 'src/code/project/form-select.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/form-select.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do Select do Custom Form.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/input-presets.test.tsx src/code/project/input-otp.interaction.test.tsx src/code/project/phone-input.test.tsx src/code/project/prompt-input.interaction.test.tsx src/code/project/input-text.inline.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao dos inputs nativos.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/star-rating-okestre.test.tsx src/code/project/spinner-text-okestre.test.tsx src/code/project/avatar-okestre.test.tsx src/code/project/avatar.interaction.test.tsx src/code/project/focus-style.test.tsx src/code/project/choicebox-okestre.test.tsx src/code/project/semantic-colors.test.ts src/code/project/checkbox-okestre.test.tsx src/code/project/buttons-okestre.test.tsx src/code/project/button-appearances.test.tsx src/code/project/button-editor-controls.test.tsx src/canvas-sandbox/sandbox-code-host.test.ts src/editor/tools/SizeTool.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao dos componentes nativos.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-canvas-theme.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar fundo tematico do canvas.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/canvas/canvas-theme.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do tema do canvas.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/variant-condition.ts') -Destination (Join-Path $stage 'src/code/variants/variant-condition.ts') -Force
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/variant-condition.test.ts') -Destination (Join-Path $stage 'src/code/variants/variant-condition.test.ts') -Force
    & node (Join-Path $PSScriptRoot 'prepare-builder-conditional-variants.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar variantes condicionais.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-variant-state.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar estado das variantes.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-exclusive-selection.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar selecao exclusiva.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-rule-text-animation.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar animacao de texto nas regras.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/rule-text-animation.test.ts') -Destination (Join-Path $stage 'src/code/generation/rule-text-animation.test.ts') -Force
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/variant-rule-hover.test.tsx') -Destination (Join-Path $stage 'src/code/variants/variant-rule-hover.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/variants/variant-condition.test.ts src/code/variants/connection-config.test.ts src/code/generation/component-logic-v2.test.ts src/code/generation/component-logic.test.ts src/code/variants/variant-rule-hover.test.tsx src/code/generation/rule-text-animation.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de variantes condicionais.' }
    # Code Components restored for all catalog entries; retain canvas compatibility for saved designs.
    & node (Join-Path $PSScriptRoot 'prepare-builder-choicebox-canvas.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar compatibilidade do canvas.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/code-catalog-restoration.test.ts') -Destination (Join-Path $stage 'src/code/project/code-catalog-restoration.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/code-catalog-restoration.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do catalogo de Code Components.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-code-capabilities.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar capacidades dos Code Components.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/code-component-capabilities.test.tsx') -Destination (Join-Path $stage 'src/code/project/code-component-capabilities.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/code-component-capabilities.test.tsx src/code/generation/component-logic-react.test.tsx src/code/generation/component-logic-v2.test.ts src/code/generation/component-logic.test.ts src/code/project/input-otp.interaction.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do SDK de Code Components.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-button-capabilities.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar variantes dos Buttons.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/button-code-capabilities.test.tsx') -Destination (Join-Path $stage 'src/code/project/button-code-capabilities.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/button-code-capabilities.test.tsx src/code/project/buttons-okestre.test.tsx src/code/project/button-appearances.test.tsx src/code/project/button-editor-controls.test.tsx src/code/project/code-component-capabilities.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao das variantes dos Buttons.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-semantic-component-colors.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao vincular as cores semanticas dos componentes.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/semantic-component-colors.test.tsx') -Destination (Join-Path $stage 'src/code/project/semantic-component-colors.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/semantic-component-colors.test.tsx src/code/project/button-code-capabilities.test.tsx src/code/project/code-component-capabilities.test.tsx src/code/project/checkbox-okestre.test.tsx src/code/project/choicebox-okestre.test.tsx src/code/project/avatar-okestre.test.tsx src/code/project/star-rating-okestre.test.tsx src/code/project/input-presets.test.tsx src/code/project/input-otp.interaction.test.tsx src/code/project/form-select.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao das cores semanticas dos componentes.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-input-borders.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao normalizar bordas dos inputs.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/input-border-style.test.tsx') -Destination (Join-Path $stage 'src/code/project/input-border-style.test.tsx') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/input-border-style.test.tsx src/code/project/input-presets.test.tsx src/code/project/form-select.test.tsx src/code/project/input-text.inline.test.tsx src/code/project/input-otp.interaction.test.tsx src/code/project/phone-input.test.tsx src/code/project/prompt-input.interaction.test.tsx src/code/project/code-component-capabilities.test.tsx src/code/project/semantic-component-colors.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao das bordas dos inputs.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-category-icons.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao padronizar icones das categorias do Builder.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-toolbar.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao padronizar barra superior do Builder.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/thinking-orbs.test.tsx src/code/project/ai-chat-bubbles.interaction.test.tsx src/code/project/ai-chat-bubbles.integration.test.ts src/editor/tools/ObjectListControl.menu-item.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do Thinking Orbs ou dos blocos do AI Chat Bubbles.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/canvas/cms-relation-patch.test.ts src/canvas/renderer-patch-skip.test.ts src/code/generation/cms-relations.test.tsx src/code/generation/cms-row-resolve.test.ts src/code/generation/bind-cms-field.test.ts src/code/generation/cms-query.test.tsx src/code/generation/cms-query-context.test.tsx src/code/stores/cms-cache.test.ts src/code/features/cms-page-bindings.test.ts src/canvas/code-component-bundle.test.tsx src/preview-sandbox/project-sender.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao dos relacionamentos dinamicos do CMS.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-element-effects.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar efeitos por elemento.' }
      & node (Join-Path $PSScriptRoot 'prepare-builder-external-preview.mjs') $stage
      if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar preview externo.' }
      & node (Join-Path $PSScriptRoot 'prepare-builder-path.mjs') $stage
      if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o editor Path.' }
      Copy-Item -LiteralPath (Join-Path $workspace 'builder/segment-cut.test.ts') -Destination (Join-Path $stage 'src/svg-editor/core/segment-cut.test.ts') -Force
      & node node_modules/vitest/vitest.mjs run src/svg-editor/core/PathModel.test.ts src/svg-editor/core/segment-cut.test.ts
      if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao do corte de segmentos.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-text-effects.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Text Effects.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/text-effects-catalog.test.ts') -Destination (Join-Path $stage 'src/code/project/text-effects-catalog.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run src/code/project/text-effects-catalog.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de Text Effects.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-cursors.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Cursors.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/cursors-catalog.test.ts') -Destination (Join-Path $stage 'src/code/project/cursors-catalog.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run src/code/project/cursors-catalog.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de Cursors.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-noises.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Noises.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/noises-catalog.test.ts') -Destination (Join-Path $stage 'src/code/project/noises-catalog.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run src/code/project/noises-catalog.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de Noises.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-interaction-animation.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Interaction Animation.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-interaction-reuse.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Interaction Reuse.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-variable-disconnect.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Variable Disconnect.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-cms-variant-record.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar CMS Variant Record.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-cursor-library.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Cursor Library.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-overlay-menu.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Overlay Menu.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-native-overlay-runtime.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Native Overlay Runtime.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/interaction-animation.test.ts') -Destination (Join-Path $stage 'src/code/variants/interaction-animation.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run src/code/variants/interaction-animation.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de Interaction Animation.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-3d.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar 3D Elements.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-three.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar WebGL & Models.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/scene-3d-catalog.test.ts') -Destination (Join-Path $stage 'src/code/project/scene-3d-catalog.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/scene-3d-catalog.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de 3D Elements.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-clip-cutouts.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar recortes personalizados.' }
    & node node_modules/vitest/vitest.mjs run src/shared/okestre-clip-cutouts.test.ts src/shared/clippath-utils.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na validacao de Clip Path.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-layer-order.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar sincronizacao das camadas.' }
    Copy-Item -LiteralPath (Join-Path $workspace 'builder/layer-order-sync.test.ts') -Destination (Join-Path $stage 'src/code/stores/layer-order-sync.test.ts') -Force
    & node node_modules/vitest/vitest.mjs run --testTimeout 20000 src/code/stores/layer-order-sync.test.ts src/code/stores/store.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes de sincronizacao das camadas.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-dimensions.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar presets de dimensoes.' }
    & node node_modules/vitest/vitest.mjs run --testTimeout 20000 src/editor/tools/dimension-presets.test.ts src/editor/tools/size-helpers.test.ts src/editor/tools/aspect-lock.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes de dimensoes.' }
    # Regression gate for standard interactions after restoring the original Builder.
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/variants/connection-config.test.ts src/code/project/legacy-master-instance-props.test.ts src/code/variants/variant-rule-hover.test.tsx src/code/generation/component-logic.test.ts src/code/generation/component-logic-v2.test.ts src/code/generation/element-visibility.test.tsx src/code/generation/variant-visibility-gen.test.ts src/code/generation/native-slot-visibility.test.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes de regressao das interacoes nativas.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-stage2.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar etapa 2.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/stage2.test.ts src/code/mutation/history-disabled.test.ts src/code/mutation/history.test.ts src/code/mutation/history-ui-location.test.ts src/code/mutation/history-budget.test.ts src/backend/autosave.single-flight.test.ts src/backend/autosave.outcome.test.ts src/backend/autosave.hold.test.ts src/editor/tools/text-fit-width.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos criterios da etapa 2 e dimensoes de texto.' }
    & node (Join-Path $PSScriptRoot 'prepare-builder-stage3.mjs') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar etapa 3.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 src/code/project/stage3.test.ts src/code/project/legacy-master-instance-props.test.ts src/code/generation/create-component-gen.test.ts src/code/project/source-export.test.ts src/code/components/instance-prop-overrides.test.ts src/code/components/instance-conditional-prop.test.ts src/code/generation/instance-event-action-gen.test.tsx src/code/generation/instance-event-close.test.ts src/preview-sandbox/responsive-instant-crossing.test.tsx src/code/generation/responsive-instance-prop-vars-gen.test.ts src/canvas/responsive-variant-map-precedence.test.ts src/code/variants/instance-size-override.test.ts src/code/generation/element-visibility.test.tsx src/code/variants/connection-config.test.ts src/code/parsing/per-variant-instance-override.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao validar instancias, variantes, interacoes ou responsividade.' }
    & python (Join-Path $PSScriptRoot 'prepare-builder-stage4.py') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar etapa 4.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 src/code/project/stage4.test.ts src/code/project/stage2.test.ts src/code/project/domain-field-binding.test.ts src/code/project/domain-collection-binding.test.ts src/code/project/export-domain-contracts.test.ts src/code/project/business-actions.test.ts src/code/generation/form-gen.test.ts src/code/project/source-export.test.ts src/code/generation/form-state-gen.test.ts src/code/generation/form-submit-gen.test.ts src/code/generation/form-fields.test.ts src/code/features/cms-page-bindings.test.ts src/code/generation/bind-cms-field.test.ts src/code/generation/cms-query.test.tsx src/code/generation/cms-row-resolve.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos contratos, formularios ou vinculacoes da etapa 4.' }
    & python (Join-Path $PSScriptRoot 'prepare-builder-stage5.py') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Stage 5 preparation failed.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 src/code/project/stage5.test.ts src/code/project/stage3.test.ts src/code/project/stage4.test.ts src/code/project/source-export.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Stage 5 tests failed.' }
    & node (Join-Path $workspace 'builder/stage5/pack-types.mjs') (Join-Path $destination 'checks') (Join-Path $stage '.delivery-types')
    if ($LASTEXITCODE -ne 0) { throw 'TypeScript validator packaging failed.' }
    & python (Join-Path $PSScriptRoot 'prepare-builder-stage6.py') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Stage 6 preparation failed.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 --disableConsoleIntercept src/stage6.test.ts src/code/project/default-code-components/ src/code/components/component-registry.test.ts src/shared/insert-items/ src/code/project/stage5.test.ts src/code/project/source-export.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Stage 6 catalogue regression failed.' }
    & python (Join-Path $PSScriptRoot 'prepare-builder-typing.py') $stage
    if ($LASTEXITCODE -ne 0) { throw 'Typing overlay preparation failed.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 src/code/project/typing.test.ts src/code/parsing/overlay-parser.test.ts src/code/oracle/overlay-dialect.test.ts src/code/project/stage5.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Typing overlay checks failed.' }
    & python (Join-Path $PSScriptRoot 'prepare-builder-states.py') $stage
    if ($LASTEXITCODE -ne 0) { throw 'State preparation failed.' }
    & node node_modules/vitest/vitest.mjs run --environment jsdom --maxWorkers 4 src/code/project/states.test.ts src/code/project/stage3.test.ts src/code/project/typing.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Visual state checks failed.' }
    & node builder-vite-build.mjs $destination
    if ($LASTEXITCODE -ne 0) { throw 'Falha no build do Builder Visual.' }
} finally { Pop-Location }
Copy-Item -LiteralPath $storage -Destination (Join-Path $destination 'local-store.mjs') -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/server.mjs') -Destination $destination -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/agent-mentions.js') -Destination $destination -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/visual-actions.js') -Destination $destination -Force
Copy-Item -LiteralPath (Join-Path $workspace 'builder/project-binding.mjs') -Destination $destination -Force
foreach ($entry in @('LICENSE','NOTICE','LUCIDE_LICENSE.txt')) {
    Copy-Item -LiteralPath (Join-Path $stage $entry) -Destination $destination -Force
}
Copy-Item -LiteralPath (Join-Path $stage 'src/code/project/default-code-components/thinking-orbs/LICENSE') -Destination (Join-Path $destination 'THINKING_ORBS_LICENSE.txt') -Force
# Include corresponding adapted source and notices, excluding dependencies, secrets and Git data.
$archiveEntries = @('assistant.html','src','public','scripts','index.html','package.json','package-lock.json','tsconfig.json','vite.config.ts','vite.sandbox.config.ts','vite.preview.config.ts','builder-vite-build.mjs','LICENSE','NOTICE','LUCIDE_LICENSE.txt','README.md') | ForEach-Object { Join-Path $stage $_ }
Compress-Archive -LiteralPath $archiveEntries -DestinationPath (Join-Path $destination 'builder-source.zip') -Force
& python (Join-Path $PSScriptRoot 'builder_release.py') seal $destination --stage $stage --inputs $inputManifest
if ($LASTEXITCODE -ne 0) { throw 'Builder artifact verification failed; prior output preserved.' }
& python (Join-Path $PSScriptRoot 'builder_release.py') verify $destination
if ($LASTEXITCODE -ne 0) { throw 'Builder integrity verification failed; prior output preserved.' }
$backup = Join-Path $outputsRoot ('builder-backup-' + [guid]::NewGuid().ToString('N'))
if (-not ([IO.Path]::GetFullPath($backup)).StartsWith($outputsRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid backup path.' }
if (Test-Path -LiteralPath $publishDestination) { Move-Item -LiteralPath $publishDestination -Destination $backup }
try { Move-Item -LiteralPath $destination -Destination $publishDestination }
catch {
    if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $publishDestination)) { Move-Item -LiteralPath $backup -Destination $publishDestination }
    throw
}
Write-Output "Builder Visual: $publishDestination"
try {
    & (Join-Path $PSScriptRoot 'remove-builder-stage.ps1') -Stage $stage
} catch {
    Write-Warning "Build concluído, mas a cópia temporária foi mantida: $stage. $($_.Exception.Message)"
}
