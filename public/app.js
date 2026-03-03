/* ==============================================
   HouseDesigner - 房屋设计软件 核心引擎
   ============================================== */

(function () {
    'use strict';

    // ==================== 配置常量 ====================
    const GRID_SIZE = 20;          // 网格大小(px) — 代表20cm
    const SNAP_THRESHOLD = 10;     // 吸附阈值(px)
    const WALL_DEFAULT_THICKNESS = 24;
    const CANVAS_W = 2000;
    const CANVAS_H = 1500;
    const PX_PER_CM = 1;          // 1px = 1cm
    const MIN_ZOOM = 0.2;
    const MAX_ZOOM = 3.0;
    const HIT_TOLERANCE = 8;

    // ==================== DOM 引用 ====================
    const canvas = document.getElementById('design-canvas');
    const ctx = canvas.getContext('2d');
    const container = document.getElementById('canvas-container');
    const cursorInfo = document.getElementById('cursor-info');
    const statusTool = document.getElementById('status-tool');
    const statusPos = document.getElementById('status-pos');
    const statusObjects = document.getElementById('status-objects');
    const zoomDisplay = document.getElementById('zoom-display');
    const wallSettings = document.getElementById('wall-settings');
    const wallThicknessInput = document.getElementById('wall-thickness');

    // ==================== 应用状态 ====================
    const state = {
        tool: 'select',
        zoom: 1.0,
        panX: 0,
        panY: 0,
        gridEnabled: true,
        snapEnabled: true,
        isDrawing: false,
        isPanning: false,
        drawStart: null,
        dragTarget: null,
        dragOffset: { x: 0, y: 0 },
        selectedId: null,
        hoveredId: null,
        wallThickness: WALL_DEFAULT_THICKNESS,
        objects: [],        // 所有设计对象
        undoStack: [],
        redoStack: [],
        nextId: 1,
        layers: [
            { id: 'walls', name: '墙体', color: '#555555', visible: true },
            { id: 'doors', name: '门', color: '#8B4513', visible: true },
            { id: 'windows', name: '窗户', color: '#4A90D9', visible: true },
            { id: 'furniture', name: '家具', color: '#5C8A5C', visible: true },
            { id: 'dimensions', name: '标注', color: '#E06030', visible: true },
            { id: 'text', name: '文字', color: '#333333', visible: true },
        ],
        textDialogCallback: null,
    };

    // ==================== 对象工厂 ====================
    function createObject(type, props) {
        const obj = {
            id: state.nextId++,
            type,
            layer: layerForType(type),
            ...props
        };
        return obj;
    }

    function layerForType(type) {
        const map = {
            wall: 'walls', room: 'walls',
            door: 'doors', window: 'windows',
            furniture: 'furniture',
            dimension: 'dimensions',
            text: 'text'
        };
        return map[type] || 'walls';
    }

    // ==================== 家具定义 ====================
    const FURNITURE_DEFS = {
        'sofa':          { w: 180, h: 80,  label: '沙发',   color: '#5C8A5C' },
        'armchair':      { w: 80,  h: 80,  label: '扶手椅', color: '#6B9B6B' },
        'coffee-table':  { w: 100, h: 60,  label: '茶几',   color: '#8B7355' },
        'tv-stand':      { w: 160, h: 40,  label: '电视柜', color: '#6B6B6B' },
        'bed-double':    { w: 200, h: 180, label: '双人床', color: '#7B9DC5' },
        'bed-single':    { w: 200, h: 100, label: '单人床', color: '#7B9DC5' },
        'wardrobe':      { w: 180, h: 60,  label: '衣柜',   color: '#A0845C' },
        'nightstand':    { w: 50,  h: 50,  label: '床头柜', color: '#B08C5A' },
        'dining-table':  { w: 120, h: 120, label: '餐桌',   color: '#8B7355' },
        'chair':         { w: 45,  h: 45,  label: '餐椅',   color: '#A09080' },
        'toilet':        { w: 50,  h: 65,  label: '马桶',   color: '#D0D0D0' },
        'bathtub':       { w: 170, h: 75,  label: '浴缸',   color: '#B0D0E8' },
        'sink':          { w: 55,  h: 45,  label: '洗手台', color: '#C8D8E4' },
        'stove':         { w: 80,  h: 60,  label: '灶台',   color: '#606060' },
    };

    // ==================== 初始化 ====================
    function init() {
        canvas.width = CANVAS_W;
        canvas.height = CANVAS_H;
        centerCanvas();
        bindEvents();
        buildLayerList();
        render();
    }

    function centerCanvas() {
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        state.panX = (cw - CANVAS_W * state.zoom) / 2;
        state.panY = (ch - CANVAS_H * state.zoom) / 2;
        updateCanvasTransform();
    }

    function updateCanvasTransform() {
        canvas.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
        canvas.style.transformOrigin = '0 0';
        zoomDisplay.textContent = Math.round(state.zoom * 100) + '%';
    }

    // ==================== 事件绑定 ====================
    function bindEvents() {
        // 工具选择
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', () => selectTool(btn.dataset.tool));
        });

        // Header 按钮
        document.getElementById('btn-undo').addEventListener('click', undo);
        document.getElementById('btn-redo').addEventListener('click', redo);
        document.getElementById('btn-zoom-in').addEventListener('click', () => setZoom(state.zoom + 0.1));
        document.getElementById('btn-zoom-out').addEventListener('click', () => setZoom(state.zoom - 0.1));
        document.getElementById('btn-zoom-fit').addEventListener('click', centerCanvas);
        document.getElementById('btn-grid-toggle').addEventListener('click', toggleGrid);
        document.getElementById('btn-snap-toggle').addEventListener('click', toggleSnap);
        document.getElementById('btn-export').addEventListener('click', exportPNG);
        document.getElementById('btn-save').addEventListener('click', saveProject);
        document.getElementById('btn-load').addEventListener('click', () => document.getElementById('file-load-input').click());
        document.getElementById('file-load-input').addEventListener('change', loadProject);
        document.getElementById('btn-clear').addEventListener('click', clearCanvas);
        document.getElementById('btn-delete-selected').addEventListener('click', deleteSelected);

        // Canvas
        canvas.addEventListener('mousedown', onCanvasMouseDown);
        canvas.addEventListener('mousemove', onCanvasMouseMove);
        canvas.addEventListener('mouseup', onCanvasMouseUp);
        canvas.addEventListener('wheel', onCanvasWheel, { passive: false });
        canvas.addEventListener('dblclick', onCanvasDoubleClick);

        // Container for panning
        container.addEventListener('mousedown', onContainerMouseDown);
        window.addEventListener('mousemove', onContainerMouseMove);
        window.addEventListener('mouseup', onContainerMouseUp);

        // Keyboard shortcuts
        window.addEventListener('keydown', onKeyDown);

        // 墙体厚度
        wallThicknessInput.addEventListener('change', () => {
            state.wallThickness = parseInt(wallThicknessInput.value) || WALL_DEFAULT_THICKNESS;
        });

        // Properties
        bindPropertyInputs();

        // Furniture drag
        bindFurnitureDrag();

        // Panel toggles
        document.querySelectorAll('.panel-header[data-toggle]').forEach(hdr => {
            hdr.addEventListener('click', () => {
                const contentId = hdr.dataset.toggle;
                const content = document.getElementById(contentId);
                hdr.classList.toggle('collapsed');
                content.classList.toggle('collapsed');
            });
        });

        // Text dialog
        document.getElementById('text-ok').addEventListener('click', confirmTextDialog);
        document.getElementById('text-cancel').addEventListener('click', cancelTextDialog);

        // Resize
        window.addEventListener('resize', () => { updateCanvasTransform(); render(); });
    }

    // ==================== 工具切换 ====================
    function selectTool(tool) {
        state.tool = tool;
        state.isDrawing = false;
        state.drawStart = null;

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        const active = document.querySelector(`.tool-btn[data-tool="${tool}"]`);
        if (active) active.classList.add('active');

        const toolNames = {
            select: '选择', pan: '平移', wall: '画墙', room: '画房间',
            door: '放置门', window: '放置窗', dimension: '标注',
            text: '文字', eraser: '删除'
        };
        statusTool.textContent = '工具: ' + (toolNames[tool] || tool);

        // Cursor
        const cursors = {
            select: 'default', pan: 'grab', wall: 'crosshair', room: 'crosshair',
            door: 'copy', window: 'copy', dimension: 'crosshair',
            text: 'text', eraser: 'pointer'
        };
        canvas.style.cursor = cursors[tool] || 'default';

        // 显示墙体设置
        wallSettings.style.display = (tool === 'wall' || tool === 'room') ? 'flex' : 'none';

        render();
    }

    // ==================== 坐标工具 ====================
    function screenToCanvas(e) {
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / state.zoom;
        const y = (e.clientY - rect.top) / state.zoom;
        return { x, y };
    }

    function snapToGrid(v) {
        return state.snapEnabled ? Math.round(v / GRID_SIZE) * GRID_SIZE : v;
    }

    function snapPoint(p) {
        return { x: snapToGrid(p.x), y: snapToGrid(p.y) };
    }

    function distance(a, b) {
        return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
    }

    // ==================== Canvas 鼠标事件 ====================
    function onCanvasMouseDown(e) {
        if (e.button !== 0) return;
        const p = screenToCanvas(e);
        const sp = snapPoint(p);

        switch (state.tool) {
            case 'select':
                handleSelectDown(p, e);
                break;
            case 'wall':
                state.isDrawing = true;
                state.drawStart = sp;
                break;
            case 'room':
                state.isDrawing = true;
                state.drawStart = sp;
                break;
            case 'door':
            case 'window':
                placeDoorWindow(sp, state.tool);
                break;
            case 'dimension':
                if (!state.isDrawing) {
                    state.isDrawing = true;
                    state.drawStart = sp;
                } else {
                    finishDimension(sp);
                }
                break;
            case 'text':
                openTextDialog(sp);
                break;
            case 'eraser':
                eraseAtPoint(p);
                break;
        }
    }

    function onCanvasMouseMove(e) {
        const p = screenToCanvas(e);
        const sp = snapPoint(p);

        statusPos.textContent = `X: ${Math.round(sp.x)} Y: ${Math.round(sp.y)}`;

        // Hovering
        if (state.tool === 'select' || state.tool === 'eraser') {
            const hit = hitTest(p);
            state.hoveredId = hit ? hit.id : null;
        }

        // Dragging selected
        if (state.tool === 'select' && state.dragTarget) {
            const obj = state.dragTarget;
            if (obj.type === 'wall' || obj.type === 'dimension') {
                const dx = sp.x - state.dragOffset.x;
                const dy = sp.y - state.dragOffset.y;
                obj.x1 += dx; obj.y1 += dy;
                obj.x2 += dx; obj.y2 += dy;
                state.dragOffset = { x: sp.x, y: sp.y };
            } else {
                obj.x = sp.x - state.dragOffset.x;
                obj.y = sp.y - state.dragOffset.y;
            }
            render();
            updatePropertiesPanel();
            return;
        }

        // Drawing preview
        if (state.isDrawing) {
            // Show cursor info
            if (state.tool === 'wall' || state.tool === 'dimension') {
                const d = distance(state.drawStart, sp);
                showCursorInfo(e, `${Math.round(d)} cm`);
            } else if (state.tool === 'room') {
                const w = Math.abs(sp.x - state.drawStart.x);
                const h = Math.abs(sp.y - state.drawStart.y);
                showCursorInfo(e, `${Math.round(w)} × ${Math.round(h)} cm`);
            }
            state.drawEnd = sp;
            render();
        } else {
            hideCursorInfo();
            render();
        }
    }

    function onCanvasMouseUp(e) {
        if (e.button !== 0) return;
        const p = screenToCanvas(e);
        const sp = snapPoint(p);

        if (state.tool === 'select' && state.dragTarget) {
            pushUndo();
            state.dragTarget = null;
            return;
        }

        if (state.tool === 'wall' && state.isDrawing) {
            if (distance(state.drawStart, sp) > 5) {
                // 对齐到水平/垂直（如果接近）
                const aligned = alignLine(state.drawStart, sp);
                pushUndo();
                state.objects.push(createObject('wall', {
                    x1: aligned.x1, y1: aligned.y1,
                    x2: aligned.x2, y2: aligned.y2,
                    thickness: state.wallThickness,
                    color: '#555555'
                }));
            }
            state.isDrawing = false;
            state.drawStart = null;
            hideCursorInfo();
            render();
        }

        if (state.tool === 'room' && state.isDrawing) {
            if (distance(state.drawStart, sp) > 10) {
                pushUndo();
                const x = Math.min(state.drawStart.x, sp.x);
                const y = Math.min(state.drawStart.y, sp.y);
                const w = Math.abs(sp.x - state.drawStart.x);
                const h = Math.abs(sp.y - state.drawStart.y);
                const t = state.wallThickness;
                // 创建四面墙
                state.objects.push(createObject('wall', { x1: x, y1: y, x2: x + w, y2: y, thickness: t, color: '#555555' }));
                state.objects.push(createObject('wall', { x1: x + w, y1: y, x2: x + w, y2: y + h, thickness: t, color: '#555555' }));
                state.objects.push(createObject('wall', { x1: x + w, y1: y + h, x2: x, y2: y + h, thickness: t, color: '#555555' }));
                state.objects.push(createObject('wall', { x1: x, y1: y + h, x2: x, y2: y, thickness: t, color: '#555555' }));
                // 房间标签
                state.objects.push(createObject('text', {
                    x: x + w / 2, y: y + h / 2,
                    text: '房间', fontSize: 18,
                    color: '#888888', rotation: 0
                }));
            }
            state.isDrawing = false;
            state.drawStart = null;
            hideCursorInfo();
            render();
        }

        updateObjectCount();
    }

    function onCanvasDoubleClick(e) {
        const p = screenToCanvas(e);
        const hit = hitTest(p);
        if (hit && hit.type === 'text') {
            state.selectedId = hit.id;
            openTextDialogForEdit(hit);
        }
    }

    // ==================== 线段对齐 ====================
    function alignLine(start, end) {
        const dx = Math.abs(end.x - start.x);
        const dy = Math.abs(end.y - start.y);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        if (angle < 15) {
            return { x1: start.x, y1: start.y, x2: end.x, y2: start.y };
        } else if (angle > 75) {
            return { x1: start.x, y1: start.y, x2: start.x, y2: end.y };
        }
        return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }

    // ==================== 平移(Pan) ====================
    function onContainerMouseDown(e) {
        if (state.tool === 'pan' || e.button === 1 || (e.button === 0 && e.altKey)) {
            state.isPanning = true;
            state.panStart = { x: e.clientX - state.panX, y: e.clientY - state.panY };
            canvas.style.cursor = 'grabbing';
            e.preventDefault();
        }
    }

    function onContainerMouseMove(e) {
        if (state.isPanning) {
            state.panX = e.clientX - state.panStart.x;
            state.panY = e.clientY - state.panStart.y;
            updateCanvasTransform();
        }
    }

    function onContainerMouseUp(e) {
        if (state.isPanning) {
            state.isPanning = false;
            canvas.style.cursor = state.tool === 'pan' ? 'grab' : 'default';
        }
    }

    // ==================== 缩放 ====================
    function onCanvasWheel(e) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.08 : 0.08;
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, state.zoom + delta));

        // Zoom toward cursor
        const rect = container.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const scale = newZoom / state.zoom;
        state.panX = mx - (mx - state.panX) * scale;
        state.panY = my - (my - state.panY) * scale;
        state.zoom = newZoom;

        updateCanvasTransform();
        render();
    }

    function setZoom(z) {
        state.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
        updateCanvasTransform();
        render();
    }

    // ==================== 选择 & 拖动 ====================
    function handleSelectDown(p, e) {
        const hit = hitTest(p);
        if (hit) {
            state.selectedId = hit.id;
            const sp = snapPoint(p);
            if (hit.type === 'wall' || hit.type === 'dimension') {
                state.dragOffset = { x: sp.x, y: sp.y };
            } else {
                state.dragOffset = { x: sp.x - hit.x, y: sp.y - hit.y };
            }
            state.dragTarget = hit;
            updatePropertiesPanel();
        } else {
            state.selectedId = null;
            state.dragTarget = null;
            updatePropertiesPanel();
        }
        render();
    }

    // ==================== 碰撞检测 ====================
    function hitTest(p) {
        // 从上层到下层遍历（后添加的在上面）
        for (let i = state.objects.length - 1; i >= 0; i--) {
            const obj = state.objects[i];
            const layer = state.layers.find(l => l.id === obj.layer);
            if (layer && !layer.visible) continue;

            if (hitTestObject(obj, p)) return obj;
        }
        return null;
    }

    function hitTestObject(obj, p) {
        const tol = HIT_TOLERANCE / state.zoom;
        switch (obj.type) {
            case 'wall':
            case 'dimension':
                return distToSegment(p, { x: obj.x1, y: obj.y1 }, { x: obj.x2, y: obj.y2 }) < (obj.thickness || 10) / 2 + tol;
            case 'door':
            case 'window':
            case 'furniture':
            case 'text': {
                const bounds = getObjectBounds(obj);
                return p.x >= bounds.x - tol && p.x <= bounds.x + bounds.w + tol &&
                       p.y >= bounds.y - tol && p.y <= bounds.y + bounds.h + tol;
            }
            default:
                return false;
        }
    }

    function distToSegment(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return distance(p, a);
        let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
    }

    function getObjectBounds(obj) {
        switch (obj.type) {
            case 'wall':
            case 'dimension':
                return {
                    x: Math.min(obj.x1, obj.x2),
                    y: Math.min(obj.y1, obj.y2),
                    w: Math.abs(obj.x2 - obj.x1) || obj.thickness,
                    h: Math.abs(obj.y2 - obj.y1) || obj.thickness
                };
            case 'door':
                return { x: obj.x, y: obj.y, w: obj.w || 80, h: obj.h || 20 };
            case 'window':
                return { x: obj.x, y: obj.y, w: obj.w || 100, h: obj.h || 15 };
            case 'furniture':
                return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
            case 'text': {
                const fs = obj.fontSize || 16;
                const textW = (obj.text || '').length * fs * 0.6;
                return { x: obj.x - textW / 2, y: obj.y - fs / 2, w: textW, h: fs };
            }
            default:
                return { x: obj.x || 0, y: obj.y || 0, w: 50, h: 50 };
        }
    }

    // ==================== 门/窗放置 ====================
    function placeDoorWindow(p, type) {
        pushUndo();
        if (type === 'door') {
            state.objects.push(createObject('door', {
                x: p.x - 40, y: p.y - 10,
                w: 80, h: 20,
                rotation: 0, color: '#8B4513'
            }));
        } else {
            state.objects.push(createObject('window', {
                x: p.x - 50, y: p.y - 8,
                w: 100, h: 15,
                rotation: 0, color: '#4A90D9'
            }));
        }
        updateObjectCount();
        render();
    }

    // ==================== 尺寸标注 ====================
    function finishDimension(endP) {
        if (distance(state.drawStart, endP) > 5) {
            pushUndo();
            const aligned = alignLine(state.drawStart, endP);
            state.objects.push(createObject('dimension', {
                x1: aligned.x1, y1: aligned.y1,
                x2: aligned.x2, y2: aligned.y2,
                thickness: 2, color: '#E06030'
            }));
        }
        state.isDrawing = false;
        state.drawStart = null;
        hideCursorInfo();
        updateObjectCount();
        render();
    }

    // ==================== 文字输入 ====================
    function openTextDialog(p) {
        const dialog = document.getElementById('text-dialog');
        const input = document.getElementById('text-input');
        dialog.style.display = 'flex';
        input.value = '';
        input.focus();
        state.textDialogCallback = (text, fontSize) => {
            if (text.trim()) {
                pushUndo();
                state.objects.push(createObject('text', {
                    x: p.x, y: p.y,
                    text: text.trim(),
                    fontSize, color: '#333333',
                    rotation: 0
                }));
                updateObjectCount();
                render();
            }
        };
    }

    function openTextDialogForEdit(obj) {
        const dialog = document.getElementById('text-dialog');
        const input = document.getElementById('text-input');
        const sizeInput = document.getElementById('text-size-input');
        dialog.style.display = 'flex';
        input.value = obj.text || '';
        sizeInput.value = obj.fontSize || 16;
        input.focus();
        state.textDialogCallback = (text, fontSize) => {
            if (text.trim()) {
                pushUndo();
                obj.text = text.trim();
                obj.fontSize = fontSize;
                render();
            }
        };
    }

    function confirmTextDialog() {
        const text = document.getElementById('text-input').value;
        const fontSize = parseInt(document.getElementById('text-size-input').value) || 16;
        document.getElementById('text-dialog').style.display = 'none';
        if (state.textDialogCallback) {
            state.textDialogCallback(text, fontSize);
            state.textDialogCallback = null;
        }
    }

    function cancelTextDialog() {
        document.getElementById('text-dialog').style.display = 'none';
        state.textDialogCallback = null;
    }

    // ==================== 删除 ====================
    function eraseAtPoint(p) {
        const hit = hitTest(p);
        if (hit) {
            pushUndo();
            state.objects = state.objects.filter(o => o.id !== hit.id);
            if (state.selectedId === hit.id) state.selectedId = null;
            updateObjectCount();
            render();
        }
    }

    function deleteSelected() {
        if (state.selectedId !== null) {
            pushUndo();
            state.objects = state.objects.filter(o => o.id !== state.selectedId);
            state.selectedId = null;
            updatePropertiesPanel();
            updateObjectCount();
            render();
        }
    }

    // ==================== 撤销/重做 ====================
    function pushUndo() {
        state.undoStack.push(JSON.parse(JSON.stringify(state.objects)));
        if (state.undoStack.length > 50) state.undoStack.shift();
        state.redoStack = [];
    }

    function undo() {
        if (state.undoStack.length === 0) return;
        state.redoStack.push(JSON.parse(JSON.stringify(state.objects)));
        state.objects = state.undoStack.pop();
        state.selectedId = null;
        updatePropertiesPanel();
        updateObjectCount();
        render();
    }

    function redo() {
        if (state.redoStack.length === 0) return;
        state.undoStack.push(JSON.parse(JSON.stringify(state.objects)));
        state.objects = state.redoStack.pop();
        state.selectedId = null;
        updatePropertiesPanel();
        updateObjectCount();
        render();
    }

    // ==================== 键盘快捷键 ====================
    function onKeyDown(e) {
        // 如果焦点在输入框中则不处理
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

        if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); undo(); }
        if (e.key === 'z' && (e.ctrlKey || e.metaKey) && e.shiftKey) { e.preventDefault(); redo(); }
        if (e.key === 'y' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); redo(); }
        if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(); }
        if (e.key === 'Escape') {
            state.isDrawing = false;
            state.drawStart = null;
            state.selectedId = null;
            state.dragTarget = null;
            hideCursorInfo();
            render();
        }

        // 快捷工具
        const toolKeys = { v: 'select', h: 'pan', w: 'wall', r: 'room', d: 'door', n: 'window', m: 'dimension', t: 'text', e: 'eraser' };
        if (toolKeys[e.key] && !e.ctrlKey && !e.metaKey) {
            selectTool(toolKeys[e.key]);
        }
    }

    // ==================== 网格/吸附切换 ====================
    function toggleGrid() {
        state.gridEnabled = !state.gridEnabled;
        document.getElementById('btn-grid-toggle').classList.toggle('active', state.gridEnabled);
        render();
    }

    function toggleSnap() {
        state.snapEnabled = !state.snapEnabled;
        document.getElementById('btn-snap-toggle').classList.toggle('active', state.snapEnabled);
    }

    // ==================== 信息提示 ====================
    function showCursorInfo(e, text) {
        cursorInfo.textContent = text;
        cursorInfo.style.display = 'block';
        const rect = container.getBoundingClientRect();
        cursorInfo.style.left = (e.clientX - rect.left + 15) + 'px';
        cursorInfo.style.top = (e.clientY - rect.top - 25) + 'px';
    }

    function hideCursorInfo() {
        cursorInfo.style.display = 'none';
    }

    function updateObjectCount() {
        statusObjects.textContent = '对象: ' + state.objects.length;
    }

    // ==================== 渲染引擎 ====================
    function render() {
        ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

        // 背景
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // 网格
        if (state.gridEnabled) drawGrid();

        // 绘制所有对象
        const layerOrder = ['walls', 'doors', 'windows', 'furniture', 'dimensions', 'text'];
        for (const layerId of layerOrder) {
            const layer = state.layers.find(l => l.id === layerId);
            if (!layer || !layer.visible) continue;

            for (const obj of state.objects) {
                if (obj.layer !== layerId) continue;
                drawObject(obj);
            }
        }

        // 绘制预览（当前正在绘制的）
        if (state.isDrawing && state.drawStart && state.drawEnd) {
            drawPreview();
        }

        // 选中高亮
        if (state.selectedId !== null) {
            const sel = state.objects.find(o => o.id === state.selectedId);
            if (sel) drawSelectionHighlight(sel);
        }

        // 悬停高亮
        if (state.hoveredId !== null && state.hoveredId !== state.selectedId) {
            const hov = state.objects.find(o => o.id === state.hoveredId);
            if (hov) drawHoverHighlight(hov);
        }

        updateLayerCounts();
    }

    function drawGrid() {
        ctx.save();
        ctx.strokeStyle = '#E8E8E8';
        ctx.lineWidth = 0.5;

        for (let x = 0; x <= CANVAS_W; x += GRID_SIZE) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, CANVAS_H);
            ctx.stroke();
        }
        for (let y = 0; y <= CANVAS_H; y += GRID_SIZE) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(CANVAS_W, y);
            ctx.stroke();
        }

        // 粗网格线 (100cm = 1m)
        ctx.strokeStyle = '#D0D0D0';
        ctx.lineWidth = 1;
        for (let x = 0; x <= CANVAS_W; x += GRID_SIZE * 5) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, CANVAS_H);
            ctx.stroke();
        }
        for (let y = 0; y <= CANVAS_H; y += GRID_SIZE * 5) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(CANVAS_W, y);
            ctx.stroke();
        }

        ctx.restore();
    }

    function drawObject(obj) {
        ctx.save();
        switch (obj.type) {
            case 'wall': drawWall(obj); break;
            case 'door': drawDoor(obj); break;
            case 'window': drawWindow(obj); break;
            case 'furniture': drawFurniture(obj); break;
            case 'dimension': drawDimension(obj); break;
            case 'text': drawText(obj); break;
        }
        ctx.restore();
    }

    // --- 墙体 ---
    function drawWall(obj) {
        ctx.strokeStyle = obj.color || '#555555';
        ctx.lineWidth = obj.thickness || WALL_DEFAULT_THICKNESS;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(obj.x1, obj.y1);
        ctx.lineTo(obj.x2, obj.y2);
        ctx.stroke();

        // 墙体长度标注（自动）
        const len = distance({ x: obj.x1, y: obj.y1 }, { x: obj.x2, y: obj.y2 });
        if (len > 40) {
            const mx = (obj.x1 + obj.x2) / 2;
            const my = (obj.y1 + obj.y2) / 2;
            const angle = Math.atan2(obj.y2 - obj.y1, obj.x2 - obj.x1);
            const offset = (obj.thickness || WALL_DEFAULT_THICKNESS) / 2 + 14;

            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(angle);
            ctx.fillStyle = '#888888';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(Math.round(len) + 'cm', 0, -offset);
            ctx.restore();
        }
    }

    // --- 门 ---
    function drawDoor(obj) {
        ctx.save();
        const cx = obj.x + (obj.w || 80) / 2;
        const cy = obj.y + (obj.h || 20) / 2;
        ctx.translate(cx, cy);
        ctx.rotate((obj.rotation || 0) * Math.PI / 180);

        const w = obj.w || 80;
        const h = obj.h || 20;

        // 门框
        ctx.fillStyle = obj.color || '#8B4513';
        ctx.fillRect(-w / 2, -h / 2, w, h);

        // 门扇弧线
        ctx.strokeStyle = obj.color || '#8B4513';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(-w / 2, -h / 2, w * 0.9, 0, Math.PI / 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 标签
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('门', 0, 0);

        ctx.restore();
    }

    // --- 窗户 ---
    function drawWindow(obj) {
        ctx.save();
        const cx = obj.x + (obj.w || 100) / 2;
        const cy = obj.y + (obj.h || 15) / 2;
        ctx.translate(cx, cy);
        ctx.rotate((obj.rotation || 0) * Math.PI / 180);

        const w = obj.w || 100;
        const h = obj.h || 15;

        // 窗框
        ctx.fillStyle = obj.color || '#4A90D9';
        ctx.fillRect(-w / 2, -h / 2, w, h);

        // 窗格线
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(0, h / 2);
        ctx.stroke();

        // 双线标记
        ctx.strokeStyle = '#2A70B9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-w / 2, -2);
        ctx.lineTo(w / 2, -2);
        ctx.moveTo(-w / 2, 2);
        ctx.lineTo(w / 2, 2);
        ctx.stroke();

        ctx.restore();
    }

    // --- 家具 ---
    function drawFurniture(obj) {
        ctx.save();
        const cx = obj.x + obj.w / 2;
        const cy = obj.y + obj.h / 2;
        ctx.translate(cx, cy);
        ctx.rotate((obj.rotation || 0) * Math.PI / 180);

        const w = obj.w;
        const h = obj.h;

        // 背景
        ctx.fillStyle = obj.color || '#AAA';
        ctx.strokeStyle = darkenColor(obj.color || '#AAA', 30);
        ctx.lineWidth = 1.5;

        // 基于家具类型绘制不同形状
        const ftype = obj.furnitureType;
        if (ftype === 'dining-table') {
            // 圆形餐桌
            ctx.beginPath();
            ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        } else if (ftype === 'toilet') {
            // 马桶形状
            ctx.beginPath();
            ctx.rect(-w / 2, -h / 2, w, h * 0.4);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, h * 0.15, w / 2, h * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        } else if (ftype === 'bathtub') {
            ctx.beginPath();
            roundRect(ctx, -w / 2, -h / 2, w, h, 15);
            ctx.fill();
            ctx.stroke();
            // 内部
            ctx.fillStyle = lightenColor(obj.color || '#AAA', 30);
            roundRect(ctx, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 10);
            ctx.fill();
        } else if (ftype === 'sink') {
            ctx.beginPath();
            ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // 水龙头点
            ctx.fillStyle = '#888';
            ctx.beginPath();
            ctx.arc(0, -h / 2 + 8, 3, 0, Math.PI * 2);
            ctx.fill();
        } else if (ftype === 'sofa') {
            // 沙发带扶手
            roundRect(ctx, -w / 2, -h / 2, w, h, 6);
            ctx.fill();
            ctx.stroke();
            // 座垫
            ctx.fillStyle = lightenColor(obj.color || '#AAA', 15);
            ctx.fillRect(-w / 2 + 10, -h / 2 + 4, w - 20, h * 0.6);
            // 扶手
            ctx.fillStyle = darkenColor(obj.color || '#AAA', 15);
            ctx.fillRect(-w / 2, -h / 2, 10, h);
            ctx.fillRect(w / 2 - 10, -h / 2, 10, h);
        } else if (ftype === 'bed-double' || ftype === 'bed-single') {
            // 床
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            // 枕头
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#CCC';
            if (ftype === 'bed-double') {
                roundRect(ctx, -w / 2 + 8, -h / 2 + 8, w / 2 - 12, 30, 4);
                ctx.fill(); ctx.stroke();
                roundRect(ctx, 4, -h / 2 + 8, w / 2 - 12, 30, 4);
                ctx.fill(); ctx.stroke();
            } else {
                roundRect(ctx, -w / 2 + 8, -h / 2 + 8, w - 16, 30, 4);
                ctx.fill(); ctx.stroke();
            }
            // 被子线
            ctx.strokeStyle = darkenColor(obj.color || '#AAA', 20);
            ctx.lineWidth = 1;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(-w / 2 + 4, -h / 2 + 50);
            ctx.lineTo(w / 2 - 4, -h / 2 + 50);
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (ftype === 'wardrobe') {
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            // 门缝
            ctx.strokeStyle = darkenColor(obj.color || '#AAA', 20);
            ctx.beginPath();
            ctx.moveTo(0, -h / 2);
            ctx.lineTo(0, h / 2);
            ctx.stroke();
            // 把手
            ctx.fillStyle = '#888';
            ctx.beginPath();
            ctx.arc(-6, 0, 2.5, 0, Math.PI * 2);
            ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (ftype === 'stove') {
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            // 炉灶圆
            ctx.strokeStyle = '#888';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(-w / 4, 0, 12, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(w / 4, 0, 12, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            // 默认矩形
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
        }

        // 标签
        ctx.fillStyle = '#333';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(obj.label || '', 0, 0);

        ctx.restore();
    }

    // --- 尺寸标注 ---
    function drawDimension(obj) {
        const dx = obj.x2 - obj.x1;
        const dy = obj.y2 - obj.y1;
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const offset = 20;

        // 偏移线
        const nx = -Math.sin(angle) * offset;
        const ny = Math.cos(angle) * offset;

        ctx.strokeStyle = obj.color || '#E06030';
        ctx.fillStyle = obj.color || '#E06030';
        ctx.lineWidth = 1.5;

        // 主线
        ctx.beginPath();
        ctx.moveTo(obj.x1 + nx, obj.y1 + ny);
        ctx.lineTo(obj.x2 + nx, obj.y2 + ny);
        ctx.stroke();

        // 端点线
        ctx.beginPath();
        ctx.moveTo(obj.x1, obj.y1);
        ctx.lineTo(obj.x1 + nx * 1.3, obj.y1 + ny * 1.3);
        ctx.moveTo(obj.x2, obj.y2);
        ctx.lineTo(obj.x2 + nx * 1.3, obj.y2 + ny * 1.3);
        ctx.stroke();

        // 箭头
        drawArrow(obj.x1 + nx, obj.y1 + ny, angle, 8);
        drawArrow(obj.x2 + nx, obj.y2 + ny, angle + Math.PI, 8);

        // 文字
        const mx = (obj.x1 + obj.x2) / 2 + nx;
        const my = (obj.y1 + obj.y2) / 2 + ny;
        ctx.save();
        ctx.translate(mx, my);
        let textAngle = angle;
        if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) textAngle += Math.PI;
        ctx.rotate(textAngle);
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(Math.round(len) + ' cm', 0, -4);
        ctx.restore();
    }

    function drawArrow(x, y, angle, size) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-size, -size / 2.5);
        ctx.lineTo(-size, size / 2.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    // --- 文字 ---
    function drawText(obj) {
        ctx.save();
        ctx.translate(obj.x, obj.y);
        ctx.rotate((obj.rotation || 0) * Math.PI / 180);
        ctx.fillStyle = obj.color || '#333333';
        ctx.font = (obj.fontSize || 16) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(obj.text || '', 0, 0);
        ctx.restore();
    }

    // --- 预览 ---
    function drawPreview() {
        const start = state.drawStart;
        const end = state.drawEnd;
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.globalAlpha = 0.6;

        if (state.tool === 'wall') {
            const aligned = alignLine(start, end);
            ctx.strokeStyle = '#555555';
            ctx.lineWidth = state.wallThickness;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(aligned.x1, aligned.y1);
            ctx.lineTo(aligned.x2, aligned.y2);
            ctx.stroke();
        } else if (state.tool === 'room') {
            const x = Math.min(start.x, end.x);
            const y = Math.min(start.y, end.y);
            const w = Math.abs(end.x - start.x);
            const h = Math.abs(end.y - start.y);
            ctx.strokeStyle = '#555555';
            ctx.lineWidth = state.wallThickness;
            ctx.strokeRect(x, y, w, h);
        } else if (state.tool === 'dimension') {
            ctx.strokeStyle = '#E06030';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(start.x, start.y);
            ctx.lineTo(end.x, end.y);
            ctx.stroke();
        }

        ctx.restore();
    }

    // --- 选中高亮 ---
    function drawSelectionHighlight(obj) {
        const bounds = getObjectBounds(obj);
        ctx.save();
        ctx.strokeStyle = '#2196F3';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 3]);

        if (obj.type === 'wall') {
            ctx.beginPath();
            ctx.moveTo(obj.x1, obj.y1);
            ctx.lineTo(obj.x2, obj.y2);
            ctx.lineWidth = (obj.thickness || WALL_DEFAULT_THICKNESS) + 6;
            ctx.stroke();

            // 端点
            ctx.setLineDash([]);
            ctx.fillStyle = '#2196F3';
            [{ x: obj.x1, y: obj.y1 }, { x: obj.x2, y: obj.y2 }].forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
                ctx.fill();
            });
        } else {
            ctx.strokeRect(bounds.x - 4, bounds.y - 4, bounds.w + 8, bounds.h + 8);

            // 调整手柄
            ctx.setLineDash([]);
            ctx.fillStyle = '#2196F3';
            const handles = [
                { x: bounds.x - 4, y: bounds.y - 4 },
                { x: bounds.x + bounds.w + 4, y: bounds.y - 4 },
                { x: bounds.x - 4, y: bounds.y + bounds.h + 4 },
                { x: bounds.x + bounds.w + 4, y: bounds.y + bounds.h + 4 },
            ];
            handles.forEach(h => {
                ctx.fillRect(h.x - 3, h.y - 3, 6, 6);
            });
        }

        ctx.restore();
    }

    function drawHoverHighlight(obj) {
        const bounds = getObjectBounds(obj);
        ctx.save();
        ctx.strokeStyle = 'rgba(33,150,243,0.4)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);

        if (obj.type === 'wall') {
            ctx.beginPath();
            ctx.moveTo(obj.x1, obj.y1);
            ctx.lineTo(obj.x2, obj.y2);
            ctx.lineWidth = (obj.thickness || WALL_DEFAULT_THICKNESS) + 4;
            ctx.stroke();
        } else {
            ctx.strokeRect(bounds.x - 2, bounds.y - 2, bounds.w + 4, bounds.h + 4);
        }

        ctx.restore();
    }

    // ==================== 家具拖放 ====================
    function bindFurnitureDrag() {
        document.querySelectorAll('.furniture-item').forEach(el => {
            el.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('furniture-type', el.dataset.furniture);
                e.dataTransfer.effectAllowed = 'copy';
            });
        });

        canvas.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        canvas.addEventListener('drop', (e) => {
            e.preventDefault();
            const ftype = e.dataTransfer.getData('furniture-type');
            if (!ftype || !FURNITURE_DEFS[ftype]) return;

            const def = FURNITURE_DEFS[ftype];
            const p = screenToCanvas(e);
            const sp = snapPoint(p);

            pushUndo();
            state.objects.push(createObject('furniture', {
                x: sp.x - def.w / 2,
                y: sp.y - def.h / 2,
                w: def.w, h: def.h,
                furnitureType: ftype,
                label: def.label,
                color: def.color,
                rotation: 0
            }));
            updateObjectCount();
            render();
        });
    }

    // ==================== 属性面板 ====================
    function bindPropertyInputs() {
        const inputs = ['prop-x', 'prop-y', 'prop-w', 'prop-h', 'prop-rotation', 'prop-thickness', 'prop-label', 'prop-text-value'];
        inputs.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('change', () => applyPropertyChange());
        });
        document.getElementById('prop-color').addEventListener('input', () => applyPropertyChange());
    }

    function updatePropertiesPanel() {
        const noSel = document.getElementById('no-selection');
        const selProps = document.getElementById('selection-props');

        if (state.selectedId === null) {
            noSel.style.display = 'block';
            selProps.style.display = 'none';
            return;
        }

        const obj = state.objects.find(o => o.id === state.selectedId);
        if (!obj) {
            noSel.style.display = 'block';
            selProps.style.display = 'none';
            return;
        }

        noSel.style.display = 'none';
        selProps.style.display = 'block';

        const typeNames = { wall: '墙体', door: '门', window: '窗户', furniture: '家具', dimension: '标注', text: '文字' };
        document.getElementById('prop-type').textContent = typeNames[obj.type] || obj.type;

        if (obj.type === 'wall' || obj.type === 'dimension') {
            document.getElementById('prop-x').value = Math.round(obj.x1);
            document.getElementById('prop-y').value = Math.round(obj.y1);
            document.getElementById('prop-w').value = Math.round(Math.abs(obj.x2 - obj.x1));
            document.getElementById('prop-h').value = Math.round(Math.abs(obj.y2 - obj.y1));
        } else {
            document.getElementById('prop-x').value = Math.round(obj.x || 0);
            document.getElementById('prop-y').value = Math.round(obj.y || 0);
            document.getElementById('prop-w').value = Math.round(obj.w || 0);
            document.getElementById('prop-h').value = Math.round(obj.h || 0);
        }

        document.getElementById('prop-rotation').value = obj.rotation || 0;
        document.getElementById('prop-color').value = obj.color || '#333333';

        // 厚度行
        const thickRow = document.getElementById('prop-thickness-row');
        if (obj.type === 'wall') {
            thickRow.style.display = 'flex';
            document.getElementById('prop-thickness').value = obj.thickness || WALL_DEFAULT_THICKNESS;
        } else {
            thickRow.style.display = 'none';
        }

        // 文字行
        const textRow = document.getElementById('prop-text-row');
        if (obj.type === 'text') {
            textRow.style.display = 'flex';
            document.getElementById('prop-text-value').value = obj.text || '';
        } else {
            textRow.style.display = 'none';
        }

        document.getElementById('prop-label').value = obj.label || '';
    }

    function applyPropertyChange() {
        if (state.selectedId === null) return;
        const obj = state.objects.find(o => o.id === state.selectedId);
        if (!obj) return;

        pushUndo();

        const x = parseFloat(document.getElementById('prop-x').value) || 0;
        const y = parseFloat(document.getElementById('prop-y').value) || 0;
        const w = parseFloat(document.getElementById('prop-w').value) || 0;
        const h = parseFloat(document.getElementById('prop-h').value) || 0;

        if (obj.type === 'wall' || obj.type === 'dimension') {
            obj.x1 = x; obj.y1 = y;
            obj.x2 = x + w; obj.y2 = y + h;
        } else {
            obj.x = x; obj.y = y;
            if (obj.w !== undefined) obj.w = w;
            if (obj.h !== undefined) obj.h = h;
        }

        obj.rotation = parseFloat(document.getElementById('prop-rotation').value) || 0;
        obj.color = document.getElementById('prop-color').value;

        if (obj.type === 'wall') {
            obj.thickness = parseInt(document.getElementById('prop-thickness').value) || WALL_DEFAULT_THICKNESS;
        }
        if (obj.type === 'text') {
            obj.text = document.getElementById('prop-text-value').value;
        }

        obj.label = document.getElementById('prop-label').value;

        render();
    }

    // ==================== 图层面板 ====================
    function buildLayerList() {
        const list = document.getElementById('layer-list');
        list.innerHTML = '';

        state.layers.forEach(layer => {
            const el = document.createElement('div');
            el.className = 'layer-item';
            el.innerHTML = `
                <span class="layer-visibility" data-layer="${layer.id}">${layer.visible ? '👁' : '🚫'}</span>
                <span class="layer-color" style="background:${layer.color}"></span>
                <span class="layer-name">${layer.name}</span>
                <span class="layer-count" id="layer-count-${layer.id}">0</span>
            `;
            el.querySelector('.layer-visibility').addEventListener('click', (e) => {
                e.stopPropagation();
                layer.visible = !layer.visible;
                buildLayerList();
                render();
            });
            list.appendChild(el);
        });
    }

    function updateLayerCounts() {
        state.layers.forEach(layer => {
            const count = state.objects.filter(o => o.layer === layer.id).length;
            const el = document.getElementById('layer-count-' + layer.id);
            if (el) el.textContent = count;
        });
    }

    // ==================== 导出 ====================
    function exportPNG() {
        // 临时关闭网格和选中效果
        const prevGrid = state.gridEnabled;
        const prevSel = state.selectedId;
        const prevHov = state.hoveredId;
        state.gridEnabled = false;
        state.selectedId = null;
        state.hoveredId = null;
        render();

        const link = document.createElement('a');
        link.download = 'house-design-' + Date.now() + '.png';
        link.href = canvas.toDataURL('image/png');
        link.click();

        state.gridEnabled = prevGrid;
        state.selectedId = prevSel;
        state.hoveredId = prevHov;
        render();
    }

    // ==================== 保存/加载 ====================
    function saveProject() {
        const data = {
            version: 1,
            objects: state.objects,
            nextId: state.nextId,
            wallThickness: state.wallThickness
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.download = 'house-design-' + Date.now() + '.json';
        link.href = URL.createObjectURL(blob);
        link.click();
    }

    function loadProject(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target.result);
                if (data.objects) {
                    pushUndo();
                    state.objects = data.objects;
                    state.nextId = data.nextId || state.objects.length + 1;
                    state.wallThickness = data.wallThickness || WALL_DEFAULT_THICKNESS;
                    wallThicknessInput.value = state.wallThickness;
                    state.selectedId = null;
                    updatePropertiesPanel();
                    updateObjectCount();
                    render();
                }
            } catch (err) {
                alert('加载失败：文件格式不正确');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    }

    // ==================== 清空 ====================
    function clearCanvas() {
        if (state.objects.length === 0) return;
        if (!confirm('确认要清空所有设计内容吗？')) return;
        pushUndo();
        state.objects = [];
        state.selectedId = null;
        updatePropertiesPanel();
        updateObjectCount();
        render();
    }

    // ==================== 辅助绘图函数 ====================
    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function darkenColor(hex, amount) {
        const c = hexToRgb(hex);
        return rgbToHex(
            Math.max(0, c.r - amount),
            Math.max(0, c.g - amount),
            Math.max(0, c.b - amount)
        );
    }

    function lightenColor(hex, amount) {
        const c = hexToRgb(hex);
        return rgbToHex(
            Math.min(255, c.r + amount),
            Math.min(255, c.g + amount),
            Math.min(255, c.b + amount)
        );
    }

    function hexToRgb(hex) {
        hex = hex.replace('#', '');
        if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
        return {
            r: parseInt(hex.substr(0, 2), 16),
            g: parseInt(hex.substr(2, 2), 16),
            b: parseInt(hex.substr(4, 2), 16)
        };
    }

    function rgbToHex(r, g, b) {
        return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    }

    // ==================== 启动 ====================
    init();

})();
