import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import './App.css';
import {
  renderSequenceDiagram,
  applyFlowPositionsToDOM,
  applySequencePositionsToDOM,
  roundedOrthogonalPath,
  applyOrthogonalSegmentDrag,
  findNearestOrthogonalSegment,
  getFlowEdgePositionKey,
} from './renderer';
import {
  parseSequenceDSL,
  addParticipantToCode,
  addMessageToCode,
  addNoteToCode,
  updateParticipantInCode,
  deleteParticipantFromCode,
  updateMessageInCode,
  deleteMessageFromCode,
  updateNoteInCode,
  deleteNoteFromCode,
  tokenizeSequenceLine,
  SEQUENCE_ADD_ITEMS,
  ARROW_OPTIONS,
} from './utils/sequenceSync';
import {
  parseFlowchartDSL,
  buildNewFlowNode,
  addNodeToCode,
  insertNodeOnEdgeInCode,
  updateNodeInCode,
  deleteNodeFromCode,
  addEdgeToCode,
  updateEdgeInCode,
  deleteEdgeFromCode,
  tokenizeFlowLine,
  FLOW_ADD_ITEMS,
  FLOW_ARROWS,
  DEFAULT_FLOW_CODE,
} from './utils/flowSync';
import { palette, FONT } from './theme/flowTheme';
import DiagramCodeEditor from './components/DiagramCodeEditor';
import {
  TopBar,
  CanvasToolbar,
  ZoomControls,
  GuidePanel,
  StatusBar,
  EdgeQuickAddMenu,
} from './components/DiagramToolbar';
import { StartTypePanel } from './components/StartTypePanel';
import { FlowPropertiesPanel } from './components/FlowPropertiesPanel';
import { SequencePropertiesPanel } from './components/SequencePropertiesPanel';

const INITIAL_SEQUENCE_CODE = `sequenceDiagram\n`;
const INITIAL_FLOW_CODE = `flowchart TD\n`;

const DEFAULT_EXAMPLE_CODE = `title: Authentication & Query Flow

actor User [bg: #eff6ff, border: #3b82f6, color: #1e40af]
participant App as Web App [bg: #fcf7f2, border: #f97316, color: #9a3412]
participant API as Gateway Service [bg: #f0fdf4, border: #22c55e, color: #166534]
database DB as Primary Database [bg: #fdf2f8, border: #ec4899, color: #9d174d]

User -> App: Enter username & password
App -> API: POST /auth/login (user, pass) [color: #2f6bd6, moving: true]
activate API [bg: #22c55e, border: #166534]

note over API: Validate credentials\\nand hash passwords [bg: #fef9c3, border: #eab308, color: #713f12]

API -> DB: Query user profile record [color: #22c55e, moving: true]
activate DB [bg: #ec4899, border: #9d174d]
DB --> API: Return user profile data [color: #64748b]
deactivate DB

API -> API: Verify security hash

alt Success
  API --> App: 200 OK (JWT Access Token) [color: #22c55e]
else Failure
  API --> App: 401 Unauthorized [color: #ef4444]
end

deactivate API
App --> User: Render dashboard interface [color: #2f6bd6]
`;

const DIAGRAM_TYPE_CONFIG = {
  sequence: {
    label: 'Sequence diagram',
    badge: 'SD',
    initialCode: INITIAL_SEQUENCE_CODE,
    exampleCode: DEFAULT_EXAMPLE_CODE,
  },
  flow: {
    label: 'Flow diagram',
    badge: 'FD',
    initialCode: INITIAL_FLOW_CODE,
    exampleCode: DEFAULT_FLOW_CODE,
  },
};

function parseErrorToLine(errMsg) {
  if (!errMsg) return [];
  const msg = String(errMsg);
  const lineMatch = msg.match(/line\s+(\d+)/i);
  const line = lineMatch ? Math.max(0, parseInt(lineMatch[1], 10) - 1) : null;
  const cleanMsg = msg.replace(/\s+/g, ' ').trim();
  return [{ line, msg: cleanMsg }];
}

function getFileId() {
  let id = window.pluginAPI?.context?.fileId;
  if (id) return id;
  try {
    const url = new URL(window.location.href);
    id = url.searchParams.get('fileId');
    if (!id && window.location.hash.includes('?')) {
      id = new URLSearchParams(window.location.hash.split('?')[1]).get('fileId');
    }
  } catch (e) {}
  return id;
}

function getThemeFromUrl() {
  try {
    const url = new URL(window.location.href);
    let t = url.searchParams.get('theme');
    if (!t && window.location.hash.includes('?')) {
      t = new URLSearchParams(window.location.hash.split('?')[1]).get('theme');
    }
    return t;
  } catch (e) {
    return null;
  }
}

function App() {
  const isPreview = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      let p = url.searchParams.get('preview');
      if (!p && window.location.hash.includes('?')) {
        p = new URLSearchParams(window.location.hash.split('?')[1]).get('preview');
      }
      return p === 'true';
    } catch (e) {
      return false;
    }
  }, []);

  const [theme, setTheme] = useState(() => {
    const urlTheme = getThemeFromUrl();
    if (urlTheme === 'dark' || urlTheme === 'light') return urlTheme;
    const preloadTheme = window.pluginAPI?.context?.theme;
    if (preloadTheme === 'dark' || preloadTheme === 'light') return preloadTheme;
    return localStorage.getItem('sequence-diagram-theme') || 'light';
  });

  useEffect(() => {
    localStorage.setItem('sequence-diagram-theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.remove('light-theme', 'dark-theme');
    document.documentElement.classList.add(theme + '-theme');
  }, [theme]);

  useEffect(() => {
    const handleHashChange = () => {
      const urlTheme = getThemeFromUrl();
      if (urlTheme === 'dark' || urlTheme === 'light') setTheme(urlTheme);
    };
    const handleThemeChange = (e) => {
      const newTheme = e.detail?.theme || e.theme;
      if (newTheme === 'dark' || newTheme === 'light') setTheme(newTheme);
    };
    const handleMessage = (e) => {
      if (e.data && e.data.type === 'theme-changed') {
        const newTheme = e.data.theme;
        if (newTheme === 'dark' || newTheme === 'light') setTheme(newTheme);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('theme-changed', handleThemeChange);
    window.addEventListener('message', handleMessage);
    handleHashChange();

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('theme-changed', handleThemeChange);
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const P = palette(theme);
  const fileId = useMemo(getFileId, []);

  // Document & Editor states
  const [diagramType, setDiagramType] = useState('sequence');
  const [typeChosen, setTypeChosen] = useState(false);
  const [code, setCode] = useState(INITIAL_SEQUENCE_CODE);
  const [nodePositions, setNodePositions] = useState({});
  const [edgePositions, setEdgePositions] = useState({});
  const [seqPositions, setSeqPositions] = useState({});
  const [isReady, setIsReady] = useState(false);
  const [fileName, setFileName] = useState('Untitled diagram');
  const [breadcrumbs, setBreadcrumbs] = useState([]);
  const [contentDoc, setContentDoc] = useState(null);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [syncing, setSyncing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [parseError, setParseError] = useState(null);

  // Layout states
  const [viewMode, setViewMode] = useState('split');
  const [editorWidth, setEditorWidth] = useState(440);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [canvasW, setCanvasW] = useState(1100);

  // Canvas & Interactive states
  const [zoom, setZoom] = useState(1.0);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [selectedItem, setSelectedItem] = useState(null);
  const [connectArrows, setConnectArrows] = useState({ flow: '-->', sequence: '->' });
  const [connectDrag, setConnectDrag] = useState(null);
  const [isPanningUI, setIsPanningUI] = useState(false);
  const [isDraggingNodeUI, setIsDraggingNodeUI] = useState(false);
  const [draggingEdgeOrientUI, setDraggingEdgeOrientUI] = useState(null);
  const [quickAddMenu, setQuickAddMenu] = useState(null);

  // Refs
  const canvasContainerRef = useRef(null);
  const canvasElRef = useRef(null);
  const paperInstanceRef = useRef(null);
  const hasAutoFittedRef = useRef(false);
  const zoomRef = useRef(zoom);
  const translateRef = useRef(translate);
  const codeRef = useRef(code);
  const diagramTypeRef = useRef(diagramType);
  const nodePositionsRef = useRef(nodePositions);
  const edgePositionsRef = useRef(edgePositions);
  const seqPositionsRef = useRef(seqPositions);
  const connectArrowsRef = useRef(connectArrows);
  const connectDragRef = useRef(null);
  const elementDragRef = useRef(null);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const mouseDownPosRef = useRef({ x: 0, y: 0 });
  const clickedSelectableRef = useRef(null);
  const dragStartWidthRef = useRef(440);
  const dragStartXRef = useRef(0);

  zoomRef.current = zoom;
  translateRef.current = translate;
  codeRef.current = code;
  diagramTypeRef.current = diagramType;
  nodePositionsRef.current = nodePositions;
  edgePositionsRef.current = edgePositions;
  seqPositionsRef.current = seqPositions;
  connectArrowsRef.current = connectArrows;
  connectDragRef.current = connectDrag;

  // ── Undo / Redo History (tracks code + custom element & edge positions) ────
  const historyRef = useRef([
    {
      code: INITIAL_SEQUENCE_CODE,
      diagramType: 'sequence',
      nodePositions: {},
      edgePositions: {},
      seqPositions: {},
    },
  ]);
  const historyIdxRef = useRef(0);
  const [historyIdx, setHistoryIdx] = useState(0);
  const historyTimerRef = useRef(null);

  const resetHistory = useCallback(
    (initialCode, initialType, initNodePos = {}, initSeqPos = {}, initEdgePos = {}) => {
      clearTimeout(historyTimerRef.current);
      historyRef.current = [
        {
          code: initialCode,
          diagramType: initialType,
          nodePositions: initNodePos || {},
          edgePositions: initEdgePos || {},
          seqPositions: initSeqPos || {},
        },
      ];
      historyIdxRef.current = 0;
      setHistoryIdx(0);
    },
    []
  );

  const pushHistory = useCallback(
    (
      nextCode,
      nextType = diagramTypeRef.current,
      nextNodePos = nodePositionsRef.current,
      nextSeqPos = seqPositionsRef.current,
      nextEdgePos = edgePositionsRef.current
    ) => {
      clearTimeout(historyTimerRef.current);
      const cur = historyRef.current[historyIdxRef.current];
      if (
        cur &&
        cur.code === nextCode &&
        cur.diagramType === nextType &&
        JSON.stringify(cur.nodePositions) === JSON.stringify(nextNodePos) &&
        JSON.stringify(cur.edgePositions || {}) === JSON.stringify(nextEdgePos || {}) &&
        JSON.stringify(cur.seqPositions) === JSON.stringify(nextSeqPos)
      ) {
        return;
      }
      historyRef.current = historyRef.current.slice(0, historyIdxRef.current + 1);
      historyRef.current.push({
        code: nextCode,
        diagramType: nextType,
        nodePositions: { ...(nextNodePos || {}) },
        edgePositions: { ...(nextEdgePos || {}) },
        seqPositions: { ...(nextSeqPos || {}) },
      });
      if (historyRef.current.length > 100) historyRef.current.shift();
      historyIdxRef.current = historyRef.current.length - 1;
      setHistoryIdx(historyIdxRef.current);
    },
    []
  );

  const queueHistory = useCallback(
    (nextCode, nextType = diagramTypeRef.current) => {
      clearTimeout(historyTimerRef.current);
      historyTimerRef.current = setTimeout(
        () =>
          pushHistory(
            nextCode,
            nextType,
            nodePositionsRef.current,
            seqPositionsRef.current,
            edgePositionsRef.current
          ),
        380
      );
    },
    [pushHistory]
  );

  const commitCode = useCallback(
    (nextCode, immediate = true) => {
      codeRef.current = nextCode;
      setCode(nextCode);
      if (immediate) {
        pushHistory(
          nextCode,
          diagramTypeRef.current,
          nodePositionsRef.current,
          seqPositionsRef.current,
          edgePositionsRef.current
        );
      } else {
        queueHistory(nextCode, diagramTypeRef.current);
      }
    },
    [pushHistory, queueHistory]
  );

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < historyRef.current.length - 1;

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    setHistoryIdx(historyIdxRef.current);
    const snap = historyRef.current[historyIdxRef.current];
    setDiagramType(snap.diagramType);
    setCode(snap.code);
    setNodePositions(snap.nodePositions || {});
    setEdgePositions(snap.edgePositions || {});
    setSeqPositions(snap.seqPositions || {});
    setSelectedItem(null);
  }, []);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    setHistoryIdx(historyIdxRef.current);
    const snap = historyRef.current[historyIdxRef.current];
    setDiagramType(snap.diagramType);
    setCode(snap.code);
    setNodePositions(snap.nodePositions || {});
    setEdgePositions(snap.edgePositions || {});
    setSeqPositions(snap.seqPositions || {});
    setSelectedItem(null);
  }, []);

  useEffect(() => {
    hasAutoFittedRef.current = false;
  }, [viewMode, diagramType]);

  // ── Load Initial Document ──────────────────────────────────────────────────
  useEffect(() => {
    if (isPreview) {
      let intervalId;
      const handlePreviewMsg = (e) => {
        if (e.data && e.data.type === 'LOAD_PREVIEW') {
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
          const savedData = e.data.data;
          if (savedData) {
            const c = savedData.code || '';
            const loadedType =
              savedData.diagramType || (/^\s*(flowchart|graph)\b/i.test(c) ? 'flow' : 'sequence');
            setDiagramType(loadedType);
            if (c) setCode(c);
            if (savedData.nodePositions) setNodePositions(savedData.nodePositions);
            if (savedData.edgePositions) setEdgePositions(savedData.edgePositions);
            if (savedData.seqPositions) setSeqPositions(savedData.seqPositions);
            setTypeChosen(true);
          }
          setIsReady(true);
        }
      };
      window.addEventListener('message', handlePreviewMsg);
      const sendReady = () => window.parent.postMessage({ type: 'PREVIEW_READY' }, '*');
      sendReady();
      intervalId = setInterval(sendReady, 250);
      return () => {
        window.removeEventListener('message', handlePreviewMsg);
        if (intervalId) clearInterval(intervalId);
      };
    }

    const loadInitialData = async () => {
      if (window.pluginAPI && fileId) {
        try {
          const fileInfo = await window.pluginAPI.getFileDetailsById?.(fileId);
          if (fileInfo?.title) setFileName(fileInfo.title);

          window.pluginAPI
            .getNestedPath?.({ fileId })
            .then((result) => {
              if (result) {
                setBreadcrumbs([
                  ...(result.folders || []).map((f) => ({ label: f.name, isFile: false })),
                  ...(result.file ? [{ label: result.file.title, isFile: true }] : []),
                ]);
              }
            })
            .catch(() => {});

          const data = await window.pluginAPI.getDocumentsByParentFile(fileId);
          if (data && data.length > 0) {
            const doc = data[0];
            setContentDoc(doc);

            let savedData = doc?.blocks?.[0]?.data;
            if (typeof savedData === 'string') {
              try {
                savedData = JSON.parse(savedData);
              } catch (e) {}
            }

            if (savedData && typeof savedData === 'object') {
              let loadedType = savedData.diagramType;
              const savedCode =
                savedData.code !== undefined && savedData.code !== null ? savedData.code : '';
              const savedNodePos = savedData.nodePositions || {};
              const savedEdgePos = savedData.edgePositions || {};
              const savedSeqPos = savedData.seqPositions || {};
              setNodePositions(savedNodePos);
              setEdgePositions(savedEdgePos);
              setSeqPositions(savedSeqPos);

              const trimmed = savedCode.trim();
              const hasSubstantialCode =
                trimmed !== '' &&
                trimmed !== 'sequenceDiagram' &&
                trimmed !== 'flowchart TD' &&
                trimmed !== 'graph TD';

              if (loadedType && (hasSubstantialCode || savedData.typeChosen)) {
                const c = savedCode || DIAGRAM_TYPE_CONFIG[loadedType]?.initialCode || INITIAL_SEQUENCE_CODE;
                setDiagramType(loadedType);
                setCode(c);
                resetHistory(c, loadedType, savedNodePos, savedSeqPos, savedEdgePos);
                setTypeChosen(true);
              } else if (hasSubstantialCode) {
                loadedType = /^\s*(flowchart|graph)\b/i.test(savedCode) ? 'flow' : 'sequence';
                setDiagramType(loadedType);
                setCode(savedCode);
                resetHistory(savedCode, loadedType, savedNodePos, savedSeqPos, savedEdgePos);
                setTypeChosen(true);
              } else {
                const fallbackType = loadedType || 'sequence';
                const c = savedCode || INITIAL_SEQUENCE_CODE;
                setDiagramType(fallbackType);
                setCode(c);
                resetHistory(c, fallbackType, savedNodePos, savedSeqPos, savedEdgePos);
                setTypeChosen(false);
              }

              if (savedData.viewMode !== undefined) {
                setViewMode(savedData.viewMode === 'canvas' ? 'diagram' : savedData.viewMode);
              } else if (savedData.isEditorCollapsed !== undefined) {
                setViewMode(savedData.isEditorCollapsed ? 'diagram' : 'split');
              }
              if (savedData.editorWidth !== undefined && savedData.editorWidth >= 200) {
                setEditorWidth(savedData.editorWidth);
              }
            } else {
              setTypeChosen(false);
            }
          } else {
            setTypeChosen(false);
          }
        } catch (err) {
          console.warn('Failed to load diagram data:', err);
        } finally {
          setIsReady(true);
        }
      } else {
        setIsReady(true);
      }
    };

    setTimeout(loadInitialData, 50);
  }, [fileId, isPreview, resetHistory]);

  // ── Save Document ──────────────────────────────────────────────────────────
  const handleSave = useCallback(
    async (showNotification = false) => {
      if (!window.pluginAPI?.updateDocument || !fileId) return;
      const payloadData = {
        diagramType,
        typeChosen: true,
        code,
        nodePositions,
        edgePositions,
        seqPositions,
        viewMode,
        isEditorCollapsed: viewMode === 'diagram',
        editorWidth,
      };
      const updatedContents = {
        version: contentDoc?.version || '1.0.0',
        time: Date.now(),
        blocks: [{ type: 'sequence-diagram', data: payloadData }],
        parent_file: fileId,
        _id: contentDoc?._id,
      };

      await window.pluginAPI.updateDocument(fileId, [updatedContents]);
      if (showNotification && window.pluginAPI.notify) {
        window.pluginAPI.notify('Diagram saved successfully', 'success');
      }
    },
    [
      diagramType,
      code,
      nodePositions,
      edgePositions,
      seqPositions,
      viewMode,
      editorWidth,
      fileId,
      contentDoc,
    ]
  );

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (!isReady || isPreview || !typeChosen) return;
    setSaveStatus('saving');
    const timeoutId = setTimeout(() => {
      Promise.resolve(handleSave(false))
        .then(() => setSaveStatus('saved'))
        .catch(() => setSaveStatus('error'));
    }, 1000);
    return () => clearTimeout(timeoutId);
  }, [
    diagramType,
    code,
    nodePositions,
    edgePositions,
    seqPositions,
    viewMode,
    editorWidth,
    handleSave,
    isReady,
    isPreview,
    typeChosen,
  ]);

  // ── Zoom, Fit & Auto Layout Helpers ────────────────────────────────────────
  const handleZoomFit = useCallback(() => {
    if (!canvasElRef.current || !canvasContainerRef.current) return;
    const svgEl = canvasElRef.current.querySelector('svg');
    if (!svgEl) return;

    const containerWidth = canvasContainerRef.current.clientWidth;
    const containerHeight = canvasContainerRef.current.clientHeight;
    if (containerWidth <= 0 || containerHeight <= 0) return;

    // Use actual SVG content bbox so moved elements are included when fitting
    let bx = 0;
    let by = 0;
    let bw = 0;
    let bh = 0;
    try {
      const contentBBox = svgEl.getBBox();
      if (contentBBox && contentBBox.width > 0 && contentBBox.height > 0) {
        bx = contentBBox.x;
        by = contentBBox.y;
        bw = contentBBox.width;
        bh = contentBBox.height;
      }
    } catch (_) {}

    const viewBox = svgEl.getAttribute('viewBox');
    let vx = 0;
    let vy = 0;
    let vw = bw;
    let vh = bh;
    if (viewBox) {
      const parts = viewBox.split(/\s+/).map(Number);
      if (parts.length === 4) {
        [vx, vy, vw, vh] = parts;
      }
    }
    if (!bw || !bh) {
      bx = vx;
      by = vy;
      bw = vw;
      bh = vh;
    }

    if (bw > 0 && bh > 0) {
      const padX = 96;
      const padY = 110;
      const scaleX = (containerWidth - padX) / bw;
      const scaleY = (containerHeight - padY) / bh;
      const fitScale = Math.max(0.25, Math.min(1.4, Math.min(scaleX, scaleY)));

      const offsetX = bx - vx;
      const offsetY = by - vy;
      const tx = (containerWidth - bw * fitScale) / 2 - offsetX * fitScale;
      const ty = (containerHeight - bh * fitScale) / 2 - offsetY * fitScale;

      setZoom(fitScale);
      setTranslate({ x: tx, y: ty });
    }
  }, []);

  const handleZoomIn = useCallback(() => setZoom((z) => Math.min(3.0, +(z + 0.12).toFixed(2))), []);
  const handleZoomOut = useCallback(() => setZoom((z) => Math.max(0.25, +(z - 0.12).toFixed(2))), []);

  const handleAutoLayout = useCallback(() => {
    const empty = {};
    nodePositionsRef.current = empty;
    edgePositionsRef.current = empty;
    seqPositionsRef.current = empty;
    setNodePositions(empty);
    setEdgePositions(empty);
    setSeqPositions(empty);
    if (canvasElRef.current) {
      if (diagramTypeRef.current === 'flow') {
        applyFlowPositionsToDOM(canvasElRef.current, codeRef.current, empty, empty);
      } else {
        applySequencePositionsToDOM(canvasElRef.current, empty);
      }
    }
    pushHistory(codeRef.current, diagramTypeRef.current, empty, empty, empty);
    setTimeout(handleZoomFit, 40);
  }, [pushHistory, handleZoomFit]);

  // Keep DOM positions synced whenever nodePositions / edgePositions / seqPositions change (e.g. Undo / Redo)
  useEffect(() => {
    if (!canvasElRef.current) return;
    if (diagramType === 'flow') {
      applyFlowPositionsToDOM(canvasElRef.current, code, nodePositions, edgePositions);
    } else {
      applySequencePositionsToDOM(canvasElRef.current, seqPositions);
    }
  }, [nodePositions, edgePositions, seqPositions, diagramType, code]);

  // ── Render Mermaid SVG (Debounced on code / theme / mode change) ───────────
  useEffect(() => {
    setSyncing(true);
    const timer = setTimeout(async () => {
      try {
        if (!code || code.trim().length === 0) {
          setParseError(null);
          setSyncing(false);
          if (paperInstanceRef.current) {
            try {
              paperInstanceRef.current.paper.remove();
            } catch (e) {}
            paperInstanceRef.current = null;
          }
          if (canvasElRef.current) canvasElRef.current.innerHTML = '';
          return;
        }

        if (paperInstanceRef.current) {
          try {
            paperInstanceRef.current.paper.remove();
          } catch (e) {}
          paperInstanceRef.current = null;
        }

        if (canvasElRef.current) {
          canvasElRef.current.innerHTML = '';
          const res = await renderSequenceDiagram({
            code,
            paperEl: canvasElRef.current,
            theme,
            diagramType,
            isPreview,
            nodePositions: nodePositionsRef.current,
            edgePositions: edgePositionsRef.current,
            seqPositions: seqPositionsRef.current,
          });

          setParseError(null);
          setSyncing(false);

          if (res) {
            paperInstanceRef.current = res;
            const isDefaultState =
              translateRef.current.x === 0 &&
              translateRef.current.y === 0 &&
              zoomRef.current === 1.0;

            if (isPreview || !hasAutoFittedRef.current || isDefaultState) {
              handleZoomFit();
              hasAutoFittedRef.current = true;
            }

            if (isPreview) {
              const svgEl2 = canvasElRef.current.querySelector('svg');
              let naturalHeight = 460;
              if (svgEl2) {
                try {
                  const bb = svgEl2.getBBox();
                  if (bb?.height > 0) naturalHeight = bb.height;
                } catch (_) {
                  const vb = svgEl2.getAttribute('viewBox');
                  if (vb) {
                    const parts = vb.split(/\s+/).map(Number);
                    if (parts.length === 4) naturalHeight = parts[3];
                  }
                }
              }
              window.parent.postMessage(
                { type: 'RESIZE_PREVIEW', height: Math.min(820, Math.max(360, naturalHeight + 48)) },
                '*'
              );
            }
          }
        }
      } catch (err) {
        setSyncing(false);
        setParseError(err.message || String(err));
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [code, theme, isPreview, viewMode, isGuideOpen, editorWidth, diagramType, handleZoomFit]);

  // Observe canvas size
  useEffect(() => {
    if (!canvasContainerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0) setCanvasW(width);
        if (width > 0 && height > 0) {
          if (isPreview) handleZoomFit();
          else if (!hasAutoFittedRef.current) {
            handleZoomFit();
            hasAutoFittedRef.current = true;
          }
        }
      }
    });
    ro.observe(canvasContainerRef.current);
    return () => ro.disconnect();
  }, [isPreview, handleZoomFit, isReady]);

  // Wheel zoom & pan
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;

    const onWheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = container.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const zoomFactor = e.deltaY < 0 ? 1.025 : 0.975;
        const currentZoom = zoomRef.current;
        const newZoom = Math.max(0.25, Math.min(3.0, currentZoom * zoomFactor));

        if (newZoom !== currentZoom) {
          const canvasX = (mouseX - translateRef.current.x) / currentZoom;
          const canvasY = (mouseY - translateRef.current.y) / currentZoom;
          setZoom(newZoom);
          setTranslate({ x: mouseX - canvasX * newZoom, y: mouseY - canvasY * newZoom });
        }
      } else {
        setTranslate((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [isReady, viewMode]);

  // ── Parsed DSL Models ──────────────────────────────────────────────────────
  const parsedDSL = useMemo(() => {
    if (diagramType === 'flow') return { participants: [], messages: [], notes: [], activations: [] };
    try {
      return parseSequenceDSL(code);
    } catch (e) {
      return { participants: [], messages: [], notes: [], activations: [] };
    }
  }, [code, diagramType]);

  const parsedFlowDSL = useMemo(() => {
    if (diagramType !== 'flow') return { nodes: [], edges: [], direction: 'TD' };
    try {
      return parseFlowchartDSL(code);
    } catch (e) {
      return { nodes: [], edges: [], direction: 'TD' };
    }
  }, [code, diagramType]);

  // ── Selection ↔ Code Line Highlight ────────────────────────────────────────
  const codeHighlight = useMemo(() => {
    if (!selectedItem) return null;
    const { type, data } = selectedItem;
    if (diagramType === 'flow') {
      if (type === 'flow-node') {
        const found = parsedFlowDSL.nodes.find((n) => n.id === data.id);
        return found && found.lineIndex >= 0 ? [found.lineIndex, found.lineIndex] : null;
      }
      if (type === 'flow-edge') {
        const found = parsedFlowDSL.edges[data.index];
        return found && found.lineIndex >= 0 ? [found.lineIndex, found.lineIndex] : null;
      }
    } else {
      if (type === 'participant') {
        const found = parsedDSL.participants.find((p) => p.alias === data.alias);
        return found && found.lineIndex >= 0 ? [found.lineIndex, found.lineIndex] : null;
      }
      if (type === 'message') {
        const found = parsedDSL.messages[data.index];
        return found && found.lineIndex >= 0 ? [found.lineIndex, found.lineIndex] : null;
      }
      if (type === 'note') {
        const found = parsedDSL.notes[data.index];
        return found && found.lineIndex >= 0 ? [found.lineIndex, found.lineIndex] : null;
      }
    }
    return null;
  }, [selectedItem, diagramType, parsedFlowDSL, parsedDSL]);

  const handleCaretLine = useCallback(
    (lineIdx) => {
      if (diagramType === 'flow') {
        const edgeIdx = parsedFlowDSL.edges.findIndex((e) => e.lineIndex === lineIdx);
        if (edgeIdx !== -1) {
          setSelectedItem({ type: 'flow-edge', data: { ...parsedFlowDSL.edges[edgeIdx], index: edgeIdx } });
          return;
        }
        const node = parsedFlowDSL.nodes.find((n) => n.lineIndex === lineIdx);
        if (node) {
          setSelectedItem({ type: 'flow-node', data: node });
        }
      } else {
        const pIdx = parsedDSL.participants.findIndex((p) => p.lineIndex === lineIdx);
        if (pIdx !== -1) {
          setSelectedItem({ type: 'participant', data: { ...parsedDSL.participants[pIdx], index: pIdx } });
          return;
        }
        const mIdx = parsedDSL.messages.findIndex((m) => m.lineIndex === lineIdx);
        if (mIdx !== -1) {
          setSelectedItem({ type: 'message', data: { ...parsedDSL.messages[mIdx], index: mIdx } });
          return;
        }
        const nIdx = parsedDSL.notes.findIndex((n) => n.lineIndex === lineIdx);
        if (nIdx !== -1) {
          setSelectedItem({ type: 'note', data: { ...parsedDSL.notes[nIdx], index: nIdx } });
        }
      }
    },
    [diagramType, parsedFlowDSL, parsedDSL]
  );

  // ── Sequence Interactive Editing ───────────────────────────────────────────
  const handleAddSequenceItem = useCallback(
    (kind) => {
      if (kind === 'note') {
        const res = addNoteToCode(codeRef.current);
        commitCode(res.code, true);
        setSelectedItem({ type: 'note', data: res.note });
        return;
      }
      const res = addParticipantToCode(codeRef.current, kind);
      commitCode(res.code, true);
      setSelectedItem({ type: 'participant', data: res.participant });
    },
    [commitCode]
  );

  const handleAddSequenceMessage = useCallback(
    ({ from, to, arrow, text }) => {
      const useArrow = arrow || connectArrowsRef.current.sequence || '->';
      const res = addMessageToCode(codeRef.current, {
        from,
        to,
        arrow: useArrow,
        text: text || 'Request',
      });
      commitCode(res.code, true);
      setSelectedItem({ type: 'message', data: res.message });
    },
    [commitCode]
  );

  const handleUpdateParticipant = useCallback(
    (oldAlias, patch) => {
      const updated = updateParticipantInCode(codeRef.current, oldAlias, patch);
      commitCode(updated, false);
      setSelectedItem((prev) => {
        if (!prev || prev.type !== 'participant') return prev;
        const newAlias = patch.alias !== undefined ? patch.alias.trim() || prev.data.alias : prev.data.alias;
        return {
          ...prev,
          data: {
            ...prev.data,
            ...patch,
            alias: newAlias,
            styles: { ...prev.data.styles, ...(patch.styles || {}) },
          },
        };
      });
    },
    [commitCode]
  );

  const handleDeleteParticipant = useCallback(
    (alias) => {
      commitCode(deleteParticipantFromCode(codeRef.current, alias), true);
      setSelectedItem(null);
    },
    [commitCode]
  );

  const handleUpdateMessage = useCallback(
    (index, patch) => {
      commitCode(updateMessageInCode(codeRef.current, index, patch), false);
      setSelectedItem((prev) => {
        if (!prev || prev.type !== 'message') return prev;
        return {
          ...prev,
          data: {
            ...prev.data,
            ...patch,
            styles: { ...prev.data.styles, ...(patch.styles || {}) },
          },
        };
      });
    },
    [commitCode]
  );

  const handleDeleteMessage = useCallback(
    (index) => {
      commitCode(deleteMessageFromCode(codeRef.current, index), true);
      setSelectedItem(null);
    },
    [commitCode]
  );

  const handleUpdateNote = useCallback(
    (index, patch) => {
      commitCode(updateNoteInCode(codeRef.current, index, patch), false);
      setSelectedItem((prev) => {
        if (!prev || prev.type !== 'note') return prev;
        return {
          ...prev,
          data: {
            ...prev.data,
            ...patch,
            styles: { ...prev.data.styles, ...(patch.styles || {}) },
          },
        };
      });
    },
    [commitCode]
  );

  const handleDeleteNote = useCallback(
    (index) => {
      commitCode(deleteNoteFromCode(codeRef.current, index), true);
      setSelectedItem(null);
    },
    [commitCode]
  );

  // ── Flow Interactive Editing & Edge-to-Flow Creation ──────────────────────
  const handleAddFlowNode = useCallback(
    (shapeKeyOrDef) => {
      const shapeKey = typeof shapeKeyOrDef === 'string' ? shapeKeyOrDef : shapeKeyOrDef?.key || 'rect';
      const parsed = parseFlowchartDSL(codeRef.current);
      const newNode = buildNewFlowNode(parsed.nodes, shapeKey);
      const updated = addNodeToCode(codeRef.current, newNode);
      commitCode(updated, true);
      setSelectedItem({ type: 'flow-node', data: newNode });
    },
    [commitCode]
  );

  const handleCreateConnectedFlowNode = useCallback(
    ({ sourceId, targetId = null, shapeKey = 'rect', branchLabel = '' }) => {
      const parsed = parseFlowchartDSL(codeRef.current);
      const newNode = buildNewFlowNode(parsed.nodes, shapeKey);
      const updated = addNodeToCode(codeRef.current, {
        ...newNode,
        connectFrom: sourceId || null,
        connectTo: targetId || null,
        branchLabel,
        arrowType: connectArrowsRef.current.flow || '-->',
      });
      commitCode(updated, true);
      setSelectedItem({ type: 'flow-node', data: newNode });
    },
    [commitCode]
  );

  const handleInsertNodeOnEdge = useCallback(
    (edgeIndex, shapeKey = 'rect') => {
      const parsed = parseFlowchartDSL(codeRef.current);
      const newNode = buildNewFlowNode(parsed.nodes, shapeKey);
      const updated = insertNodeOnEdgeInCode(codeRef.current, edgeIndex, newNode);
      commitCode(updated, true);
      setSelectedItem({ type: 'flow-node', data: newNode });
    },
    [commitCode]
  );

  const handleUpdateFlowNode = useCallback(
    (oldId, patch) => {
      const newId = patch.id !== undefined ? patch.id.trim() || oldId : oldId;
      if (newId !== oldId && nodePositionsRef.current[oldId]) {
        const nextPos = { ...nodePositionsRef.current, [newId]: nodePositionsRef.current[oldId] };
        delete nextPos[oldId];
        nodePositionsRef.current = nextPos;
        setNodePositions(nextPos);
      }
      const updated = updateNodeInCode(codeRef.current, oldId, patch);
      commitCode(updated, false);
      setSelectedItem((prev) => {
        if (!prev || prev.type !== 'flow-node') return prev;
        return {
          ...prev,
          data: {
            ...prev.data,
            ...patch,
            id: newId,
            styles: { ...prev.data.styles, ...(patch.styles || {}) },
          },
        };
      });
    },
    [commitCode]
  );

  const handleDeleteFlowNode = useCallback(
    (id) => {
      if (nodePositionsRef.current[id]) {
        const nextPos = { ...nodePositionsRef.current };
        delete nextPos[id];
        nodePositionsRef.current = nextPos;
        setNodePositions(nextPos);
      }
      commitCode(deleteNodeFromCode(codeRef.current, id), true);
      setSelectedItem(null);
    },
    [commitCode]
  );

  const handleAddFlowEdge = useCallback(
    (edgeData) => {
      const from = edgeData.from || edgeData.source;
      const to = edgeData.to || edgeData.target;
      if (!from || !to) return;
      const arrowType = edgeData.arrowType || edgeData.arrow || connectArrowsRef.current.flow || '-->';
      const label = edgeData.label || '';
      const updated = addEdgeToCode(codeRef.current, { from, to, label, arrowType });
      const nextParsed = parseFlowchartDSL(updated);
      const idx = nextParsed.edges.length - 1;
      commitCode(updated, true);
      if (idx >= 0) {
        setSelectedItem({ type: 'flow-edge', data: { ...nextParsed.edges[idx], index: idx } });
      }
    },
    [commitCode]
  );

  const handleUpdateFlowEdge = useCallback(
    (index, patch) => {
      commitCode(updateEdgeInCode(codeRef.current, index, patch), false);
      setSelectedItem((prev) => {
        if (!prev || prev.type !== 'flow-edge') return prev;
        const mergedStyles =
          patch.styles !== undefined
            ? { ...(prev.data.styles || {}), ...patch.styles }
            : prev.data.styles;
        if (mergedStyles) {
          Object.keys(mergedStyles).forEach((k) => {
            if (!mergedStyles[k]) delete mergedStyles[k];
          });
        }
        return { ...prev, data: { ...prev.data, ...patch, styles: mergedStyles } };
      });
    },
    [commitCode]
  );

  const handleDeleteFlowEdge = useCallback(
    (index) => {
      commitCode(deleteEdgeFromCode(codeRef.current, index), true);
      setSelectedItem(null);
    },
    [commitCode]
  );

  const handleResetFlowEdgePosition = useCallback(
    (edgeIndex) => {
      const parsed = parseFlowchartDSL(codeRef.current || '');
      const key = getFlowEdgePositionKey(parsed.edges, edgeIndex);
      if (!edgePositionsRef.current[key]) return;
      const nextEdgePos = { ...edgePositionsRef.current };
      delete nextEdgePos[key];
      edgePositionsRef.current = nextEdgePos;
      setEdgePositions(nextEdgePos);
      if (canvasElRef.current) {
        applyFlowPositionsToDOM(
          canvasElRef.current,
          codeRef.current,
          nodePositionsRef.current,
          nextEdgePos
        );
      }
      pushHistory(
        codeRef.current,
        diagramTypeRef.current,
        nodePositionsRef.current,
        seqPositionsRef.current,
        nextEdgePos
      );
    },
    [pushHistory]
  );

  const handleFlowDirection = useCallback(
    (dir) => {
      const lines = (codeRef.current || '').split('\n');
      const idx = lines.findIndex((l) => /^(flowchart|graph)\s+[A-Z]{2}/i.test(l.trim()));
      if (idx !== -1) {
        lines[idx] = `flowchart ${dir}`;
      } else {
        lines.unshift(`flowchart ${dir}`);
      }
      nodePositionsRef.current = {};
      edgePositionsRef.current = {};
      setNodePositions({});
      setEdgePositions({});
      hasAutoFittedRef.current = false;
      commitCode(lines.join('\n'), true);
    },
    [commitCode]
  );

  // ── Switch Diagram Type & Load Example ─────────────────────────────────────
  const handleSelectType = useCallback(
    (type) => {
      setDiagramType(type);
      setTypeChosen(true);
      setSelectedItem(null);
      setQuickAddMenu(null);
      nodePositionsRef.current = {};
      edgePositionsRef.current = {};
      seqPositionsRef.current = {};
      setNodePositions({});
      setEdgePositions({});
      setSeqPositions({});
      const template = DIAGRAM_TYPE_CONFIG[type]?.initialCode || INITIAL_SEQUENCE_CODE;
      setCode(template);
      pushHistory(template, type, {}, {}, {});
    },
    [pushHistory]
  );

  const handleUseExample = useCallback(
    (targetType) => {
      const chosenType = targetType || diagramType;
      setDiagramType(chosenType);
      setTypeChosen(true);
      setSelectedItem(null);
      setQuickAddMenu(null);
      nodePositionsRef.current = {};
      edgePositionsRef.current = {};
      seqPositionsRef.current = {};
      setNodePositions({});
      setEdgePositions({});
      setSeqPositions({});
      hasAutoFittedRef.current = false;
      const exCode = DIAGRAM_TYPE_CONFIG[chosenType]?.exampleCode || DEFAULT_EXAMPLE_CODE;
      setCode(exCode);
      pushHistory(exCode, chosenType, {}, {}, {});
      setTimeout(handleZoomFit, 180);
    },
    [diagramType, handleZoomFit, pushHistory]
  );

  // ── Synchronize SVG Selection Highlights ───────────────────────────────────
  useEffect(() => {
    const container = canvasElRef.current;
    if (!container) return;

    container.querySelectorAll('.seq-selected').forEach((el) => el.classList.remove('seq-selected'));
    container
      .querySelectorAll('.flow-edge-control-group')
      .forEach((el) => el.classList.remove('visible', 'selected'));

    if (!selectedItem) return;
    const { type, data } = selectedItem;

    if (type === 'participant' && data.alias) {
      container
        .querySelectorAll(`[data-component-type="participant"][data-component-alias="${data.alias}"]`)
        .forEach((el) => el.classList.add('seq-selected'));
    } else if (type === 'message' && data.index !== undefined) {
      container
        .querySelectorAll(`[data-component-type="message"][data-component-index="${data.index}"]`)
        .forEach((el) => el.classList.add('seq-selected'));
    } else if (type === 'note' && data.index !== undefined) {
      container
        .querySelectorAll(`[data-component-type="note"][data-component-index="${data.index}"]`)
        .forEach((el) => el.classList.add('seq-selected'));
    } else if (type === 'flow-node' && data.id) {
      container
        .querySelectorAll(`[data-component-type="flow-node"][data-component-id="${data.id}"]`)
        .forEach((el) => el.classList.add('seq-selected'));
    } else if (type === 'flow-edge' && data.index !== undefined) {
      container
        .querySelectorAll(`[data-component-type="flow-edge"][data-component-index="${data.index}"]`)
        .forEach((el) => el.classList.add('seq-selected'));
      container
        .querySelectorAll(`.flow-edge-control-group[data-edge-control-group="${data.index}"]`)
        .forEach((el) => el.classList.add('visible', 'selected'));
    }
  }, [selectedItem, code, diagramType, edgePositions]);

  // ── Keyboard Shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!isPreview) handleSave(true);
        return;
      }

      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedItem(null);
        setQuickAddMenu(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selectedItem) return;
        e.preventDefault();
        if (selectedItem.type === 'participant') handleDeleteParticipant(selectedItem.data.alias);
        else if (selectedItem.type === 'message') handleDeleteMessage(selectedItem.data.index);
        else if (selectedItem.type === 'note') handleDeleteNote(selectedItem.data.index);
        else if (selectedItem.type === 'flow-node') handleDeleteFlowNode(selectedItem.data.id);
        else if (selectedItem.type === 'flow-edge') handleDeleteFlowEdge(selectedItem.data.index);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isPreview,
    handleSave,
    undo,
    redo,
    selectedItem,
    handleDeleteParticipant,
    handleDeleteMessage,
    handleDeleteNote,
    handleDeleteFlowNode,
    handleDeleteFlowEdge,
  ]);

  // Helpers for reading SVG coordinates and node bounds during orthogonal line dragging
  const clientToSvgCoords = useCallback((clientX, clientY) => {
    const svgEl = canvasElRef.current?.querySelector('svg');
    if (!svgEl) return { x: 0, y: 0 };
    try {
      const ctm = svgEl.getScreenCTM?.();
      if (ctm && Math.abs(ctm.a) > 1e-4 && Math.abs(ctm.d) > 1e-4) {
        const inv = ctm.inverse();
        return {
          x: inv.a * clientX + inv.c * clientY + inv.e,
          y: inv.b * clientX + inv.d * clientY + inv.f,
        };
      }
    } catch (_) {}
    const rect = svgEl.getBoundingClientRect();
    const vb = (svgEl.getAttribute('viewBox') || '0 0 100 100').split(/\s+/).map(Number);
    const z = zoomRef.current || 1;
    return {
      x: (vb[0] || 0) + (clientX - rect.left) / z,
      y: (vb[1] || 0) + (clientY - rect.top) / z,
    };
  }, []);

  const readFlowNodeRectFromDOM = useCallback((nodeId) => {
    const g = canvasElRef.current?.querySelector(
      `g[data-component-type="flow-node"][data-component-id="${nodeId}"]`
    );
    if (!g) return null;
    const baseX = parseFloat(g.getAttribute('data-base-x') || '0');
    const baseY = parseFloat(g.getAttribute('data-base-y') || '0');
    const bx = parseFloat(g.getAttribute('data-box-x') || '-60');
    const by = parseFloat(g.getAttribute('data-box-y') || '-20');
    const bw = parseFloat(g.getAttribute('data-box-w') || '120');
    const bh = parseFloat(g.getAttribute('data-box-h') || '40');
    const off = nodePositionsRef.current?.[nodeId] || { dx: 0, dy: 0 };
    const cx = baseX + (off.dx || 0);
    const cy = baseY + (off.dy || 0);
    return {
      id: nodeId,
      cx,
      cy,
      left: cx + bx,
      right: cx + bx + bw,
      top: cy + by,
      bottom: cy + by + bh,
      w: bw,
      h: bh,
      shape: g.getAttribute('data-node-shape') || 'rect',
    };
  }, []);

  // ── Canvas Mouse Interaction: Connector Drag | Line Position | Element Move | Whole Diagram Pan
  const handleCanvasMouseDown = (e) => {
    if (e.button !== 0 || isPreview) return;

    const wrapRect = canvasContainerRef.current?.getBoundingClientRect();
    if (!wrapRect) return;

    // 1. Drag / Click on a Flow Node's Edge Connector Handle
    const flowHandle = e.target.closest('[data-flow-handle]');
    if (flowHandle && diagramTypeRef.current === 'flow') {
      e.preventDefault();
      e.stopPropagation();
      setQuickAddMenu(null);
      const sourceId = flowHandle.getAttribute('data-node-id');
      const side = flowHandle.getAttribute('data-flow-handle') || 'bottom';
      const dot = flowHandle.querySelector('.flow-node-handle-dot') || flowHandle;
      const hr = dot.getBoundingClientRect();
      const startX = hr.left + hr.width / 2 - wrapRect.left;
      const startY = hr.top + hr.height / 2 - wrapRect.top;
      setConnectDrag({
        mode: 'flow-node',
        sourceId,
        side,
        startX,
        startY,
        curX: e.clientX - wrapRect.left,
        curY: e.clientY - wrapRect.top,
        targetId: null,
      });
      return;
    }

    // 2. Drag on a Selected Flow Edge's Endpoint Handle (to move arrow/start to another side or node)
    const endpointHandle = e.target.closest('[data-edge-endpoint-handle]');
    if (endpointHandle && diagramTypeRef.current === 'flow') {
      e.preventDefault();
      e.stopPropagation();
      setQuickAddMenu(null);
      const role = endpointHandle.getAttribute('data-edge-endpoint-handle');
      const edgeIndex = parseInt(endpointHandle.getAttribute('data-edge-index'), 10);
      const parsed = parseFlowchartDSL(codeRef.current || '');
      const edge = parsed.edges[edgeIndex];
      const pathEl = canvasElRef.current?.querySelector(
        `path[data-component-type="flow-edge"]:not(.seq-hitbox)[data-component-index="${edgeIndex}"]`
      );
      if (edge && pathEl) {
        const dotEl = endpointHandle.querySelector('.flow-edge-endpoint-dot') || endpointHandle;
        const hr = dotEl.getBoundingClientRect();
        const handleX = hr.left + hr.width / 2 - wrapRect.left;
        const handleY = hr.top + hr.height / 2 - wrapRect.top;
        const edgeKey = pathEl.getAttribute('data-edge-key') || getFlowEdgePositionKey(parsed.edges, edgeIndex);
        const sourceSide = pathEl.getAttribute('data-source-side') || 'bottom';
        const targetSide = pathEl.getAttribute('data-target-side') || 'top';
        elementDragRef.current = {
          kind: 'flow-edge-endpoint',
          role,
          edgeIndex,
          edgeKey,
          edge,
          origSourceSide: sourceSide,
          origTargetSide: targetSide,
          startClientX: e.clientX,
          startClientY: e.clientY,
          handleX,
          handleY,
          hasMoved: false,
          reconnectedNodeId: null,
          reconnectedSide: null,
          latestEdgePositions: edgePositionsRef.current,
        };
        clickedSelectableRef.current = pathEl;
      }
      return;
    }

    // 3. Click / Drag on an Orthogonal Line Segment Connector Handle (`[data-edge-seg-handle]`)
    const segHandle = e.target.closest('[data-edge-seg-handle]');
    if (segHandle && diagramTypeRef.current === 'flow') {
      e.preventDefault();
      e.stopPropagation();
      setQuickAddMenu(null);
      const edgeIndex = parseInt(segHandle.getAttribute('data-edge-index'), 10);
      const segIndex = parseInt(segHandle.getAttribute('data-edge-seg-handle'), 10);
      const orient = segHandle.getAttribute('data-seg-orient') || 'h';
      const parsed = parseFlowchartDSL(codeRef.current || '');
      const edge = parsed.edges[edgeIndex];
      const pathEl = canvasElRef.current?.querySelector(
        `path[data-component-type="flow-edge"]:not(.seq-hitbox)[data-component-index="${edgeIndex}"]`
      );
      if (edge && pathEl) {
        const dotEl = segHandle.querySelector('.flow-edge-seg-dot') || segHandle;
        const hr = dotEl.getBoundingClientRect();
        const handleX = hr.left + hr.width / 2 - wrapRect.left;
        const handleY = hr.top + hr.height / 2 - wrapRect.top;
        let initialPts = [];
        try {
          initialPts = JSON.parse(pathEl.getAttribute('data-ortho-pts') || '[]');
        } catch (_) {}
        const rectA = readFlowNodeRectFromDOM(edge.from);
        const rectB = readFlowNodeRectFromDOM(edge.to);
        if (initialPts.length >= 2 && rectA && rectB) {
          const edgeKey =
            pathEl.getAttribute('data-edge-key') || getFlowEdgePositionKey(parsed.edges, edgeIndex);
          elementDragRef.current = {
            kind: 'flow-edge-seg',
            startedOnConnector: true,
            handleX,
            handleY,
            edgeIndex,
            edgeKey,
            edge,
            segIndex,
            orient,
            initialPts,
            sourceSide: pathEl.getAttribute('data-source-side') || 'bottom',
            targetSide: pathEl.getAttribute('data-target-side') || 'top',
            rectA,
            rectB,
            hasArrow: edge.arrowType !== '---',
            startClientX: e.clientX,
            startClientY: e.clientY,
            hasMoved: false,
            latestEdgePositions: edgePositionsRef.current,
          };
          clickedSelectableRef.current = pathEl;
          return;
        }
      }
    }

    // 4. Drag on a Sequence Participant's Connector Handle
    const seqHandle = e.target.closest('[data-seq-handle]');
    if (seqHandle && diagramTypeRef.current === 'sequence') {
      e.preventDefault();
      e.stopPropagation();
      const sourceAlias = seqHandle.getAttribute('data-participant-alias');
      const dot = seqHandle.querySelector('.flow-node-handle-dot') || seqHandle;
      const hr = dot.getBoundingClientRect();
      const startX = hr.left + hr.width / 2 - wrapRect.left;
      const startY = hr.top + hr.height / 2 - wrapRect.top;
      setConnectDrag({
        mode: 'seq-participant',
        sourceId: sourceAlias,
        startX,
        startY,
        curX: e.clientX - wrapRect.left,
        curY: e.clientY - wrapRect.top,
        targetId: null,
      });
      return;
    }

    // 5. Dragging a Flow Node element to move it to required position
    const flowNodeEl = e.target.closest('[data-component-type="flow-node"]');
    if (flowNodeEl && diagramTypeRef.current === 'flow') {
      e.preventDefault();
      setQuickAddMenu(null);
      const nodeId = flowNodeEl.getAttribute('data-component-id');
      const curOff = nodePositionsRef.current[nodeId] || { dx: 0, dy: 0 };
      elementDragRef.current = {
        kind: 'flow-node',
        id: nodeId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origDx: curOff.dx || 0,
        origDy: curOff.dy || 0,
        hasMoved: false,
        latestPositions: nodePositionsRef.current,
      };
      mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
      clickedSelectableRef.current = flowNodeEl;
      return;
    }

    // 6. Dragging directly on a Flow Edge path / hitbox to slide that orthogonal segment (or click to select)
    const flowEdgeEl = e.target.closest('path[data-component-type="flow-edge"]');
    if (flowEdgeEl && diagramTypeRef.current === 'flow') {
      e.preventDefault();
      setQuickAddMenu(null);
      const edgeIndex = parseInt(flowEdgeEl.getAttribute('data-component-index'), 10);
      const parsed = parseFlowchartDSL(codeRef.current || '');
      const edge = parsed.edges[edgeIndex];
      const realPathEl = canvasElRef.current?.querySelector(
        `path[data-component-type="flow-edge"]:not(.seq-hitbox)[data-component-index="${edgeIndex}"]`
      );
      if (edge && realPathEl) {
        let initialPts = [];
        try {
          initialPts = JSON.parse(realPathEl.getAttribute('data-ortho-pts') || '[]');
        } catch (_) {}
        const rectA = readFlowNodeRectFromDOM(edge.from);
        const rectB = readFlowNodeRectFromDOM(edge.to);
        if (initialPts.length >= 2 && rectA && rectB) {
          const svgPt = clientToSvgCoords(e.clientX, e.clientY);
          const segIndex = findNearestOrthogonalSegment(initialPts, svgPt.x, svgPt.y);
          const pA = initialPts[segIndex];
          const pB = initialPts[segIndex + 1];
          const orient = Math.abs(pA.y - pB.y) <= Math.abs(pA.x - pB.x) ? 'h' : 'v';
          const edgeKey =
            realPathEl.getAttribute('data-edge-key') ||
            getFlowEdgePositionKey(parsed.edges, edgeIndex);
          elementDragRef.current = {
            kind: 'flow-edge-seg',
            edgeIndex,
            edgeKey,
            edge,
            segIndex,
            orient,
            initialPts,
            sourceSide: realPathEl.getAttribute('data-source-side') || 'bottom',
            targetSide: realPathEl.getAttribute('data-target-side') || 'top',
            rectA,
            rectB,
            hasArrow: edge.arrowType !== '---',
            startClientX: e.clientX,
            startClientY: e.clientY,
            hasMoved: false,
            latestEdgePositions: edgePositionsRef.current,
          };
          clickedSelectableRef.current = realPathEl;
          return;
        }
      }
    }

    // 7. Dragging a Note element in Sequence Diagram
    const seqNoteEl = e.target.closest('[data-component-type="note"]');
    if (seqNoteEl && diagramTypeRef.current === 'sequence') {
      e.preventDefault();
      const noteIdx = seqNoteEl.getAttribute('data-component-index');
      const key = `note:${noteIdx}`;
      const curOff = seqPositionsRef.current[key] || { dx: 0, dy: 0 };
      elementDragRef.current = {
        kind: 'seq-note',
        key,
        noteIdx: parseInt(noteIdx, 10),
        startClientX: e.clientX,
        startClientY: e.clientY,
        origDx: curOff.dx || 0,
        origDy: curOff.dy || 0,
        hasMoved: false,
        latestPositions: seqPositionsRef.current,
      };
      mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
      clickedSelectableRef.current = seqNoteEl;
      return;
    }

    // 8. No movable element grabbed -> Pan/move the whole diagram!
    isPanningRef.current = true;
    setIsPanningUI(true);
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { x: e.clientX - translate.x, y: e.clientY - translate.y };
    clickedSelectableRef.current = e.target.closest('[data-component-type]');
  };

  // Double-click on a flow edge opens the quick Insert/Branch step popover right on the canvas
  const handleCanvasDoubleClick = (e) => {
    if (isPreview || diagramTypeRef.current !== 'flow') return;
    const edgeEl = e.target.closest('[data-component-type="flow-edge"]');
    if (!edgeEl) return;
    const wrapRect = canvasContainerRef.current?.getBoundingClientRect();
    if (!wrapRect) return;
    const edgeIndex = parseInt(edgeEl.getAttribute('data-component-index'), 10);
    const parsed = parseFlowchartDSL(codeRef.current || '');
    const edge = parsed.edges[edgeIndex];
    if (!edge) return;
    e.preventDefault();
    e.stopPropagation();
    setQuickAddMenu({
      mode: 'edge',
      edgeIndex,
      edge,
      sourceId: edge.from,
      x: e.clientX - wrapRect.left + 8,
      y: e.clientY - wrapRect.top + 8,
      boundsW: wrapRect.width || 900,
      boundsH: wrapRect.height || 640,
    });
  };

  const clearDropTargets = useCallback(() => {
    canvasElRef.current
      ?.querySelectorAll('.flow-connect-target')
      .forEach((el) => el.classList.remove('flow-connect-target'));
  }, []);

  const handleWindowMouseMove = useCallback(
    (e) => {
      // A. Live connector line drag
      const drag = connectDragRef.current;
      if (drag && canvasContainerRef.current) {
        const wrapRect = canvasContainerRef.current.getBoundingClientRect();
        const curX = e.clientX - wrapRect.left;
        const curY = e.clientY - wrapRect.top;

        clearDropTargets();
        const hitEl = document.elementFromPoint(e.clientX, e.clientY);
        let targetId = null;

        if (drag.mode === 'flow-node' || drag.mode === 'flow-edge') {
          const targetNodeEl = hitEl?.closest?.('[data-component-type="flow-node"]');
          const candidateId = targetNodeEl?.getAttribute('data-component-id');
          let snapX = null;
          let snapY = null;
          let snapSide = null;
          if (candidateId && candidateId !== drag.sourceId) {
            targetId = candidateId;
            targetNodeEl.classList.add('flow-connect-target');
            // Snap preview connector to the middle of the facing edge of the target node
            const handles = Array.from(targetNodeEl.querySelectorAll('[data-flow-handle]'));
            let bestDist = Infinity;
            handles.forEach((hEl) => {
              const dot = hEl.querySelector('.flow-node-handle-dot') || hEl;
              const r = dot.getBoundingClientRect();
              const hx = r.left + r.width / 2 - wrapRect.left;
              const hy = r.top + r.height / 2 - wrapRect.top;
              const d = Math.hypot(hx - drag.startX, hy - drag.startY);
              if (d < bestDist) {
                bestDist = d;
                snapX = hx;
                snapY = hy;
                snapSide = hEl.getAttribute('data-flow-handle');
              }
            });
          }
          setConnectDrag((prev) =>
            prev ? { ...prev, curX, curY, targetId, snapX, snapY, snapSide } : null
          );
          return;
        } else if (drag.mode === 'seq-participant') {
          const targetPartEl = hitEl?.closest?.('[data-component-type="participant"]');
          const candidateAlias = targetPartEl?.getAttribute('data-component-alias');
          if (candidateAlias) {
            targetId = candidateAlias;
            targetPartEl.classList.add('flow-connect-target');
          }
        }

        setConnectDrag((prev) => (prev ? { ...prev, curX, curY, targetId } : null));
        return;
      }

      // B. Moving an orthogonal line segment, endpoint anchor, or node element at 60fps
      const elDrag = elementDragRef.current;
      if (elDrag) {
        const screenDx = e.clientX - elDrag.startClientX;
        const screenDy = e.clientY - elDrag.startClientY;

        if (elDrag.kind === 'flow-edge-seg') {
          if (!elDrag.hasMoved && Math.hypot(screenDx, screenDy) > 3) {
            elDrag.hasMoved = true;
            setDraggingEdgeOrientUI(elDrag.orient);
            setSelectedItem({
              type: 'flow-edge',
              data: { ...elDrag.edge, index: elDrag.edgeIndex },
            });
          }
          if (elDrag.hasMoved && canvasElRef.current) {
            const z = zoomRef.current || 1;
            const dx = screenDx / z;
            const dy = screenDy / z;
            const res = applyOrthogonalSegmentDrag(
              elDrag.initialPts,
              elDrag.segIndex,
              dx,
              dy,
              elDrag.rectA,
              elDrag.sourceSide,
              elDrag.rectB,
              elDrag.targetSide,
              elDrag.hasArrow
            );
            const updatedEdgePos = {
              ...edgePositionsRef.current,
              [elDrag.edgeKey]: {
                sourceSide: res.sourceSide,
                targetSide: res.targetSide,
                interiorPts: res.interiorPts,
              },
            };
            elDrag.latestEdgePositions = updatedEdgePos;
            applyFlowPositionsToDOM(
              canvasElRef.current,
              codeRef.current,
              nodePositionsRef.current,
              updatedEdgePos
            );
            canvasElRef.current
              .querySelectorAll(
                `.flow-edge-control-group[data-edge-control-group="${elDrag.edgeIndex}"]`
              )
              .forEach((el) => el.classList.add('visible', 'selected'));
          }
          return;
        }

        if (elDrag.kind === 'flow-edge-endpoint') {
          if (!elDrag.hasMoved && Math.hypot(screenDx, screenDy) > 3) {
            elDrag.hasMoved = true;
            setIsDraggingNodeUI(true);
          }
          if (elDrag.hasMoved && canvasElRef.current) {
            clearDropTargets();
            const svgPt = clientToSvgCoords(e.clientX, e.clientY);
            const hitEl = document.elementFromPoint(e.clientX, e.clientY);
            const hoveredNodeEl = hitEl?.closest?.('[data-component-type="flow-node"]');
            const hoveredNodeId = hoveredNodeEl?.getAttribute('data-component-id');
            const ownNodeId = elDrag.role === 'source' ? elDrag.edge.from : elDrag.edge.to;
            const otherNodeId = elDrag.role === 'source' ? elDrag.edge.to : elDrag.edge.from;
            const activeNodeId =
              hoveredNodeId && hoveredNodeId !== otherNodeId ? hoveredNodeId : ownNodeId;
            const nRect = readFlowNodeRectFromDOM(activeNodeId);
            if (nRect) {
              const sideCandidates = [
                { side: 'top', x: nRect.cx, y: nRect.top },
                { side: 'right', x: nRect.right, y: nRect.cy },
                { side: 'bottom', x: nRect.cx, y: nRect.bottom },
                { side: 'left', x: nRect.left, y: nRect.cy },
              ];
              let bestSide = elDrag.role === 'source' ? elDrag.origSourceSide : elDrag.origTargetSide;
              let bestDist = Infinity;
              sideCandidates.forEach((c) => {
                const d = Math.hypot(svgPt.x - c.x, svgPt.y - c.y);
                if (d < bestDist) {
                  bestDist = d;
                  bestSide = c.side;
                }
              });

              if (activeNodeId !== ownNodeId && hoveredNodeEl) {
                hoveredNodeEl.classList.add('flow-connect-target');
                elDrag.reconnectedNodeId = activeNodeId;
                elDrag.reconnectedSide = bestSide;
              } else {
                elDrag.reconnectedNodeId = null;
                elDrag.reconnectedSide = null;
                const nextPosEntry = {
                  sourceSide: elDrag.role === 'source' ? bestSide : elDrag.origSourceSide,
                  targetSide: elDrag.role === 'target' ? bestSide : elDrag.origTargetSide,
                  interiorPts: [],
                };
                const updatedEdgePos = {
                  ...edgePositionsRef.current,
                  [elDrag.edgeKey]: nextPosEntry,
                };
                elDrag.latestEdgePositions = updatedEdgePos;
                applyFlowPositionsToDOM(
                  canvasElRef.current,
                  codeRef.current,
                  nodePositionsRef.current,
                  updatedEdgePos
                );
                canvasElRef.current
                  .querySelectorAll(
                    `.flow-edge-control-group[data-edge-control-group="${elDrag.edgeIndex}"]`
                  )
                  .forEach((el) => el.classList.add('visible', 'selected'));
              }
            }
          }
          return;
        }

        if (!elDrag.hasMoved && Math.hypot(screenDx, screenDy) > 4) {
          elDrag.hasMoved = true;
          setIsDraggingNodeUI(true);
          if (elDrag.kind === 'flow-node') {
            const parsed = parseFlowchartDSL(codeRef.current || '');
            const node = parsed.nodes.find(
              (n) => n.id.toLowerCase() === elDrag.id.toLowerCase()
            );
            if (node) setSelectedItem({ type: 'flow-node', data: node });
          } else if (elDrag.kind === 'seq-note') {
            const parsed = parseSequenceDSL(codeRef.current || '');
            const n = parsed.notes[elDrag.noteIdx];
            if (n) setSelectedItem({ type: 'note', data: { ...n, index: elDrag.noteIdx } });
          }
        }

        if (elDrag.hasMoved && canvasElRef.current) {
          const z = zoomRef.current || 1;
          const nextDx = Math.round((elDrag.origDx + screenDx / z) * 10) / 10;
          const nextDy = Math.round((elDrag.origDy + screenDy / z) * 10) / 10;

          if (elDrag.kind === 'flow-node') {
            const updatedPos = {
              ...nodePositionsRef.current,
              [elDrag.id]: { dx: nextDx, dy: nextDy },
            };
            elDrag.latestPositions = updatedPos;
            applyFlowPositionsToDOM(
              canvasElRef.current,
              codeRef.current,
              updatedPos,
              edgePositionsRef.current
            );
          } else if (elDrag.kind === 'seq-note') {
            const updatedSeqPos = {
              ...seqPositionsRef.current,
              [elDrag.key]: { dx: nextDx, dy: nextDy },
            };
            elDrag.latestPositions = updatedSeqPos;
            applySequencePositionsToDOM(canvasElRef.current, updatedSeqPos);
          }
        }
        return;
      }

      // C. Moving/panning the whole diagram when no element is dragged
      if (!isPanningRef.current) return;
      setTranslate({
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
    },
    [clearDropTargets, clientToSvgCoords, readFlowNodeRectFromDOM]
  );

  const selectFromElement = useCallback((selectable) => {
    if (!selectable) {
      setSelectedItem(null);
      return;
    }
    const compType = selectable.getAttribute('data-component-type');
    const compIndex = parseInt(selectable.getAttribute('data-component-index'), 10);
    const compAlias = selectable.getAttribute('data-component-alias');
    const compId = selectable.getAttribute('data-component-id');

    if (diagramTypeRef.current === 'flow') {
      const parsed = parseFlowchartDSL(codeRef.current || '');
      if (compType === 'flow-node') {
        const node = parsed.nodes.find(
          (n) => n.id.toLowerCase() === (compId || '').toLowerCase()
        );
        if (node) {
          setSelectedItem({ type: 'flow-node', data: node });
          return;
        }
      } else if (compType === 'flow-edge') {
        const edge = parsed.edges[compIndex];
        if (edge) {
          setSelectedItem({ type: 'flow-edge', data: { ...edge, index: compIndex } });
          return;
        }
      }
    } else {
      const parsed = parseSequenceDSL(codeRef.current || '');
      if (compType === 'participant') {
        const p =
          parsed.participants.find(
            (item) => item.alias.toLowerCase() === (compAlias || '').toLowerCase()
          ) || parsed.participants[compIndex];
        if (p) {
          setSelectedItem({ type: 'participant', data: { ...p, index: compIndex } });
          return;
        }
      } else if (compType === 'message') {
        const m = parsed.messages[compIndex];
        if (m) {
          setSelectedItem({ type: 'message', data: { ...m, index: compIndex } });
          return;
        }
      } else if (compType === 'note') {
        const n = parsed.notes[compIndex];
        if (n) {
          setSelectedItem({ type: 'note', data: { ...n, index: compIndex } });
          return;
        }
      }
    }
    setSelectedItem(null);
  }, []);

  const handleWindowMouseUp = useCallback(
    (e) => {
      // A. Finish connector drag
      const drag = connectDragRef.current;
      if (drag) {
        clearDropTargets();
        setConnectDrag(null);
        const wrapRect = canvasContainerRef.current?.getBoundingClientRect();
        const dropX = wrapRect ? e.clientX - wrapRect.left : drag.curX;
        const dropY = wrapRect ? e.clientY - wrapRect.top : drag.curY;
        const moved = Math.hypot(dropX - drag.startX, dropY - drag.startY);

        if (drag.mode === 'flow-node') {
          if (drag.targetId && drag.targetId !== drag.sourceId) {
            handleAddFlowEdge({
              from: drag.sourceId,
              to: drag.targetId,
              arrowType: connectArrowsRef.current.flow || '-->',
            });
          } else {
            setQuickAddMenu({
              mode: 'node',
              sourceId: drag.sourceId,
              side: drag.side,
              x: moved > 14 ? dropX : drag.startX + 14,
              y: moved > 14 ? dropY : drag.startY + 10,
              boundsW: wrapRect?.width || 900,
              boundsH: wrapRect?.height || 640,
            });
          }
        } else if (drag.mode === 'flow-edge') {
          if (moved > 14 && drag.targetId && drag.targetId !== drag.sourceId) {
            handleAddFlowEdge({
              from: drag.sourceId,
              to: drag.targetId,
              arrowType: connectArrowsRef.current.flow || '-->',
            });
          } else {
            setQuickAddMenu({
              mode: 'edge',
              edgeIndex: drag.edgeIndex,
              edge: drag.edge,
              sourceId: drag.sourceId,
              x: moved > 14 ? dropX : drag.startX + 14,
              y: moved > 14 ? dropY : drag.startY + 10,
              boundsW: wrapRect?.width || 900,
              boundsH: wrapRect?.height || 640,
            });
          }
        } else if (drag.mode === 'seq-participant') {
          if (drag.targetId && moved > 12) {
            handleAddSequenceMessage({
              from: drag.sourceId,
              to: drag.targetId,
              arrow: connectArrowsRef.current.sequence || '->',
              text: drag.targetId === drag.sourceId ? 'Internal check' : 'Request',
            });
          }
        }
        return;
      }

      // B. Finish element / orthogonal line move or click-select
      const elDrag = elementDragRef.current;
      if (elDrag) {
        elementDragRef.current = null;
        setIsDraggingNodeUI(false);
        setDraggingEdgeOrientUI(null);
        clearDropTargets();

        if (elDrag.hasMoved) {
          if (elDrag.kind === 'flow-edge-seg') {
            edgePositionsRef.current = elDrag.latestEdgePositions;
            setEdgePositions(elDrag.latestEdgePositions);
            pushHistory(
              codeRef.current,
              diagramTypeRef.current,
              nodePositionsRef.current,
              seqPositionsRef.current,
              elDrag.latestEdgePositions
            );
          } else if (elDrag.kind === 'flow-edge-endpoint') {
            if (elDrag.reconnectedNodeId) {
              const patch =
                elDrag.role === 'source'
                  ? { from: elDrag.reconnectedNodeId }
                  : { to: elDrag.reconnectedNodeId };
              const nextCode = updateEdgeInCode(codeRef.current, elDrag.edgeIndex, patch);
              const nextParsed = parseFlowchartDSL(nextCode);
              const newKey = getFlowEdgePositionKey(nextParsed.edges, elDrag.edgeIndex);
              const nextEdgePos = { ...edgePositionsRef.current };
              delete nextEdgePos[elDrag.edgeKey];
              nextEdgePos[newKey] = {
                sourceSide: elDrag.role === 'source' ? elDrag.reconnectedSide : elDrag.origSourceSide,
                targetSide: elDrag.role === 'target' ? elDrag.reconnectedSide : elDrag.origTargetSide,
                interiorPts: [],
              };
              edgePositionsRef.current = nextEdgePos;
              setEdgePositions(nextEdgePos);
              codeRef.current = nextCode;
              setCode(nextCode);
              if (nextParsed.edges[elDrag.edgeIndex]) {
                setSelectedItem({
                  type: 'flow-edge',
                  data: { ...nextParsed.edges[elDrag.edgeIndex], index: elDrag.edgeIndex },
                });
              }
              pushHistory(
                nextCode,
                diagramTypeRef.current,
                nodePositionsRef.current,
                seqPositionsRef.current,
                nextEdgePos
              );
            } else {
              edgePositionsRef.current = elDrag.latestEdgePositions;
              setEdgePositions(elDrag.latestEdgePositions);
              pushHistory(
                codeRef.current,
                diagramTypeRef.current,
                nodePositionsRef.current,
                seqPositionsRef.current,
                elDrag.latestEdgePositions
              );
            }
          } else if (elDrag.kind === 'flow-node') {
            nodePositionsRef.current = elDrag.latestPositions;
            setNodePositions(elDrag.latestPositions);
            pushHistory(
              codeRef.current,
              diagramTypeRef.current,
              elDrag.latestPositions,
              seqPositionsRef.current,
              edgePositionsRef.current
            );
          } else if (elDrag.kind === 'seq-note') {
            seqPositionsRef.current = elDrag.latestPositions;
            setSeqPositions(elDrag.latestPositions);
            pushHistory(
              codeRef.current,
              diagramTypeRef.current,
              nodePositionsRef.current,
              elDrag.latestPositions,
              edgePositionsRef.current
            );
          }
        } else {
          selectFromElement(clickedSelectableRef.current);
          // Clicking (without dragging) on an edge connector dot opens the Add/Insert Node popover like before
          if (
            (elDrag.kind === 'flow-edge-seg' && elDrag.startedOnConnector) ||
            elDrag.kind === 'flow-edge-endpoint'
          ) {
            const wrapRect = canvasContainerRef.current?.getBoundingClientRect();
            const menuX =
              elDrag.handleX !== undefined
                ? elDrag.handleX + 14
                : (wrapRect ? e.clientX - wrapRect.left : e.clientX) + 14;
            const menuY =
              elDrag.handleY !== undefined
                ? elDrag.handleY + 10
                : (wrapRect ? e.clientY - wrapRect.top : e.clientY) + 10;
            setQuickAddMenu({
              mode: 'edge',
              edgeIndex: elDrag.edgeIndex,
              edge: elDrag.edge,
              sourceId: elDrag.edge.from,
              x: menuX,
              y: menuY,
              boundsW: wrapRect?.width || 900,
              boundsH: wrapRect?.height || 640,
            });
          }
        }
        return;
      }

      // C. Finish whole-diagram pan or click
      if (!isPanningRef.current) return;
      isPanningRef.current = false;
      setIsPanningUI(false);

      const dist = Math.hypot(
        e.clientX - mouseDownPosRef.current.x,
        e.clientY - mouseDownPosRef.current.y
      );

      if (dist <= 6) {
        const selectable = e.target.closest?.('[data-component-type]') || clickedSelectableRef.current;
        selectFromElement(selectable);
      }
    },
    [clearDropTargets, handleAddFlowEdge, handleAddSequenceMessage, pushHistory, selectFromElement]
  );

  useEffect(() => {
    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [handleWindowMouseMove, handleWindowMouseUp]);

  const handlePreviewMouseDown = (e) => {
    if (e.button !== 0) return;
    isPanningRef.current = true;
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { x: e.clientX - translate.x, y: e.clientY - translate.y };
  };

  // ── Split Gutter Resizer ───────────────────────────────────────────────────
  const handleResizerMouseDown = (e) => {
    e.preventDefault();
    setIsDraggingSplit(true);
    dragStartXRef.current = e.clientX;
    dragStartWidthRef.current = editorWidth;
  };

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e) => {
      const deltaX = e.clientX - dragStartXRef.current;
      const newWidth = Math.max(0, dragStartWidthRef.current + deltaX);
      if (newWidth < 160) {
        setViewMode('diagram');
      } else {
        setViewMode('split');
        setEditorWidth(Math.min(760, newWidth));
      }
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSplit]);

  // ── Exports & Copy ─────────────────────────────────────────────────────────
  const baseName = (fileName || 'diagram').replace(/\.[^/.]+$/, '');

  const downloadBlobUrl = useCallback(
    (href, ext) => {
      const a = Object.assign(document.createElement('a'), {
        href,
        download: `${baseName}.${ext}`,
      });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },
    [baseName]
  );

  const prepareCleanSvgClone = async () => {
    if (!canvasElRef.current) return null;
    const svgEl = canvasElRef.current.querySelector('svg');
    if (!svgEl) return null;

    // Measure live content bounds including any dragged elements before cloning
    let exportBox = null;
    try {
      const bb = svgEl.getBBox();
      if (bb && bb.width > 0 && bb.height > 0) {
        const pad = 24;
        exportBox = {
          x: bb.x - pad,
          y: bb.y - pad,
          w: bb.width + pad * 2,
          h: bb.height + pad * 2,
        };
      }
    } catch (_) {}

    const svgClone = svgEl.cloneNode(true);
    svgClone
      .querySelectorAll(
        '.flow-node-handle-group, .flow-edge-add-btn, .flow-edge-handles-layer, .seq-hitbox'
      )
      .forEach((el) => el.remove());

    if (exportBox) {
      svgClone.setAttribute(
        'viewBox',
        `${exportBox.x} ${exportBox.y} ${exportBox.w} ${exportBox.h}`
      );
      svgClone.setAttribute('width', `${exportBox.w}`);
      svgClone.setAttribute('height', `${exportBox.h}`);
      svgClone.style.width = `${exportBox.w}px`;
      svgClone.style.height = `${exportBox.h}px`;
    }

    try {
      const response = await fetch(
        'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/webfonts/fa-solid-900.woff2'
      );
      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(arrayBuffer);
        for (let i = 0; i < bytes.byteLength; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        styleEl.textContent = `@font-face { font-family: 'Font Awesome 6 Free'; font-style: normal; font-weight: 900; src: url('data:font/woff2;charset=utf-8;base64,${btoa(binary)}') format('woff2'); }`;
        svgClone.insertBefore(styleEl, svgClone.firstChild);
      }
    } catch (_) {}

    return { svgEl, svgClone, exportBox };
  };

  const handleExport = useCallback(
    async (kind) => {
      if (kind === 'mmd') {
        const url = URL.createObjectURL(new Blob([codeRef.current], { type: 'text/plain' }));
        downloadBlobUrl(url, 'mmd');
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      if (kind === 'ds') {
        const payloadData = {
          diagramType,
          typeChosen: true,
          code: codeRef.current,
          nodePositions: nodePositionsRef.current,
          edgePositions: edgePositionsRef.current,
          seqPositions: seqPositionsRef.current,
          viewMode,
          isEditorCollapsed: viewMode === 'diagram',
          editorWidth,
        };
        const exportData = {
          _id: contentDoc?._id || `sequence-diagram-${Date.now()}`,
          version: contentDoc?.version || '1.0.0',
          parent_file: fileId,
          blocks: [{ type: 'sequence-diagram', data: payloadData }],
          fileType: 'sequence-diagram',
        };
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
        );
        downloadBlobUrl(url, 'ds');
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        window.pluginAPI?.notify?.('Exported successfully', 'success');
        return;
      }

      const prepared = await prepareCleanSvgClone();
      if (!prepared) {
        window.pluginAPI?.notify?.('Nothing to export', 'error');
        return;
      }

      const { svgEl, svgClone, exportBox } = prepared;
      const svgString = new XMLSerializer().serializeToString(svgClone);

      if (kind === 'svg') {
        const url = URL.createObjectURL(
          new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
        );
        downloadBlobUrl(url, 'svg');
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      if (kind === 'png') {
        const blobURL = URL.createObjectURL(
          new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
        );
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          let width = exportBox?.w || 800;
          let height = exportBox?.h || 600;
          if (!exportBox) {
            const viewBox = svgEl.getAttribute('viewBox');
            if (viewBox) {
              const parts = viewBox.split(/\s+/).map(Number);
              if (parts.length === 4) {
                width = parts[2];
                height = parts[3];
              }
            }
          }
          const pad = 32;
          const outW = width + pad * 2;
          const outH = height + pad * 2;
          const dpr = 2;
          canvas.width = outW * dpr;
          canvas.height = outH * dpr;

          const ctx = canvas.getContext('2d');
          ctx.scale(dpr, dpr);
          ctx.fillStyle = P.canvas;
          ctx.fillRect(0, 0, outW, outH);
          ctx.drawImage(image, pad, pad, width, height);

          downloadBlobUrl(canvas.toDataURL('image/png'), 'png');
          URL.revokeObjectURL(blobURL);
        };
        image.src = blobURL;
      }
    },
    [diagramType, viewMode, editorWidth, contentDoc, fileId, P.canvas, downloadBlobUrl]
  );

  const handleCopyCode = useCallback(() => {
    navigator.clipboard?.writeText(codeRef.current).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }, []);

  const aiPromptText = useMemo(() => {
    if (diagramType === 'flow') {
      return `You generate Mermaid Flowchart / Flow Diagram DSL code for the DevScribe Sequence & Flow plugin (fileType: "sequence-diagram").
Rules:
- Start with "flowchart TD" (Top to Bottom) or "flowchart LR" (Left to Right).
- Declare nodes with clean alphanumeric IDs and semantic shapes:
  - Start / End terminal: Start(["Start / End"]) [bg: #f0fdf4, border: #22c55e, color: #166534]
  - Process step:         Step1["Step label"] [bg: #eff6ff, border: #3b82f6, color: #1e40af]
  - Decision diamond:     Check1{"Condition?"} [bg: #fffbeb, border: #f59e0b, color: #92400e]
  - Database:             DB1[("Database")] [bg: #fdf2f8, border: #ec4899, color: #9d174d]
  - Subprocess:           Sub1[["Subprocess"]] [bg: #faf5ff, border: #a855f7, color: #6b21a8]
  - Error / Reject:       Err1(["400 Error"]) [bg: #fef2f2, border: #ef4444, color: #991b1b]
- Connections, branch labels, and optional line/label colors (all connectors render orthogonally anchored to the middle of node edges; never output linkStyle interpolate):
  - Solid arrow:          Start --> Step1
  - Branch with label:    Check1 -->|Yes| Sub1 [color: #16a34a, labelcolor: #166534]
  - Error branch:         Check1 -->|No| Err1 [color: #dc2626, labelcolor: #991b1b]
  - Dotted / async arrow: Sub1 -.->|Event| DB1
  - Thick arrow:          Sub1 ==> DB1
- Strict syntax safety (prevent Mermaid parse errors):
  - Put strictly ONE node declaration or ONE "A --> B" connection per line (never put two edges on one line and never chain "A --> B --> C").
  - Always wrap node labels in double quotes inside shape brackets (e.g. Step1["Send to user (default)"]).
  - NEVER use unquoted parentheses (), brackets [], braces {}, or pipes inside |...| edge labels (e.g. write Check1 -->|Send to user - default| Step1 or Check1 -->|"Send to user (default)"| Step1, NEVER Check1 -->|Send to user (default)| Step1).
  - Never use reserved Mermaid keywords ("end", "default", "subgraph", "class", "style") as a Node ID (use EndNode or DefaultStep instead).
Only output raw Mermaid code, without markdown code fences or explanations.`;
    }

    return `You generate Sequence Diagram DSL code for the DevScribe Sequence & Flow plugin (fileType: "sequence-diagram").
Rules:
- Declare participants at the top:
  actor User as Customer [bg: #eff6ff, border: #3b82f6, color: #1e40af]
  participant API as Gateway Service [bg: #f0fdf4, border: #22c55e, color: #166534]
  database DB as Primary Database [bg: #fdf2f8, border: #ec4899, color: #9d174d]
- Messages & replies:
  User -> API: POST /login [color: #2f6bd6, moving: true]
  API --> User: 200 OK [color: #16a34a]
- Activations, notes, and alt/else blocks:
  activate API
  note over API: Validate credentials
  alt Valid
    API --> User: Token
  else Invalid
    API --> User: 401 Unauthorized [color: #dc2626]
  end
  deactivate API
Only output raw Sequence DSL code, without markdown code fences or explanations.`;
  }, [diagramType]);

  const handleCopyAIContext = useCallback(() => {
    navigator.clipboard
      ?.writeText(aiPromptText)
      .then(() => window.pluginAPI?.notify?.('AI context copied', 'success'))
      .catch(() => {});
  }, [aiPromptText]);

  const isCurrentEmpty = useMemo(() => {
    if (diagramType === 'flow') return parsedFlowDSL.nodes.length === 0;
    return parsedDSL.participants.length === 0 && parsedDSL.messages.length === 0;
  }, [diagramType, parsedFlowDSL.nodes.length, parsedDSL.participants.length, parsedDSL.messages.length]);

  const errors = useMemo(() => parseErrorToLine(parseError), [parseError]);

  if (!isReady) {
    return (
      <div
        style={{
          display: 'grid',
          placeItems: 'center',
          height: '100vh',
          background: P.appBg,
          color: P.subtle,
          fontFamily: FONT,
          fontSize: 13,
        }}
      >
        Loading diagram…
      </div>
    );
  }

  /* ── Exact SVG Dot-Grid Background matching @xyflow/react <Background variant="dots" gap={20} size={1.2} color={P.dot} /> ── */
  const scaledGap = Math.max(4, 20 * zoom);
  const dotRadius = Math.max(0.4, (1.2 * zoom) / 2);
  const patternOffset = 1 + scaledGap / 2;
  const canvasDotsSvg = (
    <svg
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      <pattern
        id="sd-uml-dot-pattern"
        x={translate.x % scaledGap}
        y={translate.y % scaledGap}
        width={scaledGap}
        height={scaledGap}
        patternUnits="userSpaceOnUse"
        patternTransform={`translate(-${patternOffset},-${patternOffset})`}
      >
        <circle cx={dotRadius} cy={dotRadius} r={dotRadius} fill={P.dot} />
      </pattern>
      <rect x="0" y="0" width="100%" height="100%" fill="url(#sd-uml-dot-pattern)" />
    </svg>
  );

  /* ── Preview Mode ── */
  if (isPreview) {
    return (
      <div
        data-theme={theme}
        className={`App preview-mode ${theme}-theme`}
        style={{ width: '100%', height: '100vh', background: P.canvas, fontFamily: FONT }}
      >
        <div
          ref={canvasContainerRef}
          className="sd-canvas-wrap"
          onMouseDown={handlePreviewMouseDown}
          style={{ width: '100%', height: '100%', background: P.canvas }}
        >
          {canvasDotsSvg}
          <div className="sd-viewport" style={{ zIndex: 1 }}>
            <div
              ref={canvasElRef}
              className="joint-paper"
              style={{
                transform: `translate(${translate.x}px, ${translate.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
              }}
            />
          </div>
          <div style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 10 }}>
            <ZoomControls
              theme={theme}
              zoom={zoom}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onFit={handleZoomFit}
              isPreview
            />
          </div>
        </div>
      </div>
    );
  }

  const split = viewMode === 'split';
  const countLabel =
    diagramType === 'flow'
      ? `${parsedFlowDSL.nodes.length} ${parsedFlowDSL.nodes.length === 1 ? 'node' : 'nodes'} · ${parsedFlowDSL.edges.length} connection${parsedFlowDSL.edges.length === 1 ? '' : 's'}`
      : `${parsedDSL.participants.length} participant${parsedDSL.participants.length === 1 ? '' : 's'} · ${parsedDSL.messages.length} message${parsedDSL.messages.length === 1 ? '' : 's'}`;

  const footerLabel =
    diagramType === 'flow'
      ? `mermaid · flowchart ${parsedFlowDSL.direction || 'TD'}`
      : 'mermaid · sequenceDiagram';

  const hintText = connectDrag
    ? connectDrag.targetId
      ? `Release to connect ${connectDrag.sourceId} → ${connectDrag.targetId}`
      : diagramType === 'flow'
      ? 'Release on a node to connect, or release on empty canvas to add a new flow step'
      : 'Release on a participant to add a message'
    : canvasW >= 920 && !isCurrentEmpty
    ? diagramType === 'flow'
      ? 'Drag an element to move · Drag empty space to pan · Drag a handle to connect or add flow'
      : 'Drag notes to move · Drag empty space to pan · Drag between participants to add message'
    : '';

  return (
    <div
      data-theme={theme}
      className={`App ${theme}-theme`}
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: P.appBg,
        color: P.ink,
        fontFamily: FONT,
      }}
    >
      <TopBar
        theme={theme}
        breadcrumbs={breadcrumbs.length ? breadcrumbs : [{ label: fileName, isFile: true }]}
        diagramType={typeChosen ? diagramType : null}
        onSwitchType={handleSelectType}
        viewMode={viewMode}
        onViewMode={(m) => {
          setViewMode(m);
          if (m !== 'code') setTimeout(handleZoomFit, 80);
        }}
        syncing={syncing}
        issues={errors.length}
        saveStatus={saveStatus}
        guideOpen={isGuideOpen}
        onToggleGuide={() => setIsGuideOpen((o) => !o)}
        onExport={handleExport}
        onCopy={handleCopyCode}
        copied={copied}
      />

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        {viewMode !== 'diagram' && (
          <DiagramCodeEditor
            code={code}
            onChange={(val) => commitCode(val, false)}
            errors={errors}
            highlight={codeHighlight}
            onCaretLine={handleCaretLine}
            onCopy={handleCopyCode}
            copied={copied}
            theme={theme}
            fileLabel={`${baseName}.${diagramType === 'flow' ? 'flow' : 'seq'}.mmd`}
            badgeLabel={diagramType === 'flow' ? 'Flowchart' : 'Sequence'}
            tokenize={diagramType === 'flow' ? tokenizeFlowLine : tokenizeSequenceLine}
            style={{
              width: split ? `${editorWidth}px` : 'auto',
              flex: split ? 'none' : 1,
              height: '100%',
            }}
          />
        )}

        {split && (
          <div
            className={`sd-resizer${isDraggingSplit ? ' dragging' : ''}`}
            onMouseDown={handleResizerMouseDown}
          />
        )}

        <div
          ref={canvasContainerRef}
          className={`sd-canvas-wrap${connectDrag ? ' connecting' : ''}${isPanningUI ? ' panning' : ''}${isDraggingNodeUI ? ' dragging-node' : ''}${draggingEdgeOrientUI ? ` dragging-edge-${draggingEdgeOrientUI}` : ''}`}
          onMouseDown={handleCanvasMouseDown}
          onDoubleClick={handleCanvasDoubleClick}
          style={{ display: viewMode === 'code' ? 'none' : 'block', background: P.canvas }}
        >
          {canvasDotsSvg}
          <div className="sd-viewport" style={{ zIndex: 1 }}>
            <div
              ref={canvasElRef}
              className="joint-paper"
              style={{
                transform: `translate(${translate.x}px, ${translate.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
              }}
            />
          </div>

          {/* Live connection preview line (always orthogonal in Flow Diagram mode) */}
          {connectDrag &&
            (() => {
              const endX = connectDrag.snapX ?? connectDrag.curX;
              const endY = connectDrag.snapY ?? connectDrag.curY;
              const isFlowDrag =
                connectDrag.mode === 'flow-node' || connectDrag.mode === 'flow-edge';
              let previewPathD = '';
              if (isFlowDrag) {
                const sSide = connectDrag.side || 'bottom';
                const sx = connectDrag.startX;
                const sy = connectDrag.startY;
                let pts;
                if (sSide === 'left' || sSide === 'right') {
                  if (connectDrag.snapSide === 'top' || connectDrag.snapSide === 'bottom') {
                    pts = [{ x: sx, y: sy }, { x: endX, y: sy }, { x: endX, y: endY }];
                  } else {
                    const mx = (sx + endX) / 2;
                    pts = [
                      { x: sx, y: sy },
                      { x: mx, y: sy },
                      { x: mx, y: endY },
                      { x: endX, y: endY },
                    ];
                  }
                } else if (connectDrag.snapSide === 'left' || connectDrag.snapSide === 'right') {
                  pts = [{ x: sx, y: sy }, { x: sx, y: endY }, { x: endX, y: endY }];
                } else {
                  const my = (sy + endY) / 2;
                  pts = [
                    { x: sx, y: sy },
                    { x: sx, y: my },
                    { x: endX, y: my },
                    { x: endX, y: endY },
                  ];
                }
                previewPathD = roundedOrthogonalPath(pts, 6);
              }
              return (
                <svg
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                    zIndex: 35,
                  }}
                >
                  <defs>
                    <marker
                      id="sd-live-arrow"
                      viewBox="0 0 12 12"
                      refX="10"
                      refY="6"
                      markerWidth="10"
                      markerHeight="10"
                      orient="auto"
                    >
                      <path d="M 1 1.5 L 10.5 6 L 1 10.5 z" fill={P.accent} />
                    </marker>
                  </defs>
                  <circle
                    cx={connectDrag.startX}
                    cy={connectDrag.startY}
                    r={5.25}
                    fill={theme === 'dark' ? '#1c1c1f' : '#ffffff'}
                    stroke={P.accent}
                    strokeWidth={1.5}
                  />
                  {isFlowDrag ? (
                    <path
                      d={previewPathD}
                      fill="none"
                      stroke={P.accent}
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      markerEnd="url(#sd-live-arrow)"
                    />
                  ) : (
                    <line
                      x1={connectDrag.startX}
                      y1={connectDrag.startY}
                      x2={endX}
                      y2={endY}
                      stroke={P.accent}
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      markerEnd="url(#sd-live-arrow)"
                    />
                  )}
                </svg>
              );
            })()}

          {/* Quick-Add Connected Flow Popover */}
          {quickAddMenu && diagramType === 'flow' && (
            <EdgeQuickAddMenu
              theme={theme}
              menu={quickAddMenu}
              shapes={FLOW_ADD_ITEMS}
              existingNodes={parsedFlowDSL.nodes}
              onCreateConnectedNode={handleCreateConnectedFlowNode}
              onConnectExistingNode={handleAddFlowEdge}
              onInsertOnEdge={handleInsertNodeOnEdge}
              onBranchFromEdge={(fromId, shapeKey, branchLbl) =>
                handleCreateConnectedFlowNode({
                  sourceId: fromId,
                  shapeKey,
                  branchLabel: branchLbl,
                })
              }
              onClose={() => setQuickAddMenu(null)}
            />
          )}

          {/* Top-left floating CanvasToolbar */}
          {typeChosen && (
            <div style={{ position: 'absolute', left: 12, top: 12, zIndex: 15 }}>
              {diagramType === 'flow' ? (
                <CanvasToolbar
                  theme={theme}
                  addItems={FLOW_ADD_ITEMS}
                  onAdd={handleAddFlowNode}
                  relOptions={FLOW_ARROWS}
                  relValue={connectArrows.flow}
                  onRel={(v) => setConnectArrows((s) => ({ ...s, flow: v }))}
                  relCaption="New connections use"
                  flowDir={parsedFlowDSL.direction || 'TD'}
                  onFlowDir={handleFlowDirection}
                />
              ) : (
                <CanvasToolbar
                  theme={theme}
                  addItems={SEQUENCE_ADD_ITEMS}
                  onAdd={handleAddSequenceItem}
                  relOptions={ARROW_OPTIONS}
                  relValue={connectArrows.sequence}
                  onRel={(v) => setConnectArrows((s) => ({ ...s, sequence: v }))}
                  relCaption="New messages use"
                />
              )}
            </div>
          )}

          {/* Bottom-left floating ZoomControls */}
          {typeChosen && (
            <div style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 15 }}>
              <ZoomControls
                theme={theme}
                zoom={zoom}
                onZoomIn={handleZoomIn}
                onZoomOut={handleZoomOut}
                onFit={handleZoomFit}
                onAutoLayout={handleAutoLayout}
                onUndo={undo}
                onRedo={redo}
                canUndo={canUndo}
                canRedo={canRedo}
              />
            </div>
          )}

          {/* Bottom-center subtle interaction hint */}
          {typeChosen && hintText && (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 18,
                transform: 'translateX(-50%)',
                fontSize: 11.5,
                color: connectDrag ? P.ink : P.faint,
                fontWeight: connectDrag ? 500 : 400,
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            >
              {hintText}
            </div>
          )}

          {/* Empty diagram state */}
          {typeChosen && isCurrentEmpty && !parseError && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                pointerEvents: 'none',
                zIndex: 8,
              }}
            >
              <div
                style={{
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 600, color: P.ink }}>Empty diagram</div>
                <div style={{ fontSize: 13, color: P.subtle }}>
                  {diagramType === 'flow'
                    ? 'Add a step from the toolbar, or write Mermaid in the Code view.'
                    : 'Add a participant from the toolbar, or write Sequence DSL in the Code view.'}
                </div>
                <button
                  type="button"
                  onClick={() => handleUseExample(diagramType)}
                  style={{
                    marginTop: 6,
                    pointerEvents: 'auto',
                    height: 28,
                    padding: '0 12px',
                    border: `1px solid ${P.border}`,
                    borderRadius: 7,
                    background: P.surface,
                    color: P.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    fontFamily: FONT,
                  }}
                >
                  Use example
                </button>
              </div>
            </div>
          )}

          {/* Right-side floating Properties Panels */}
          {selectedItem &&
            diagramType === 'flow' &&
            (selectedItem.type === 'flow-node' || selectedItem.type === 'flow-edge') && (
              <FlowPropertiesPanel
                theme={theme}
                selectedItem={selectedItem}
                nodes={parsedFlowDSL.nodes}
                hasCustomEdgePosition={
                  selectedItem.type === 'flow-edge' &&
                  Boolean(
                    edgePositions[
                      getFlowEdgePositionKey(parsedFlowDSL.edges, selectedItem.data?.index)
                    ]
                  )
                }
                onResetEdgePosition={handleResetFlowEdgePosition}
                onUpdateNode={handleUpdateFlowNode}
                onDeleteNode={handleDeleteFlowNode}
                onAddEdge={handleAddFlowEdge}
                onUpdateEdge={handleUpdateFlowEdge}
                onDeleteEdge={handleDeleteFlowEdge}
                onCreateConnectedNode={handleCreateConnectedFlowNode}
                onInsertNodeOnEdge={handleInsertNodeOnEdge}
                onClose={() => setSelectedItem(null)}
              />
            )}

          {selectedItem &&
            diagramType === 'sequence' &&
            (selectedItem.type === 'participant' ||
              selectedItem.type === 'message' ||
              selectedItem.type === 'note') && (
              <SequencePropertiesPanel
                theme={theme}
                selectedItem={selectedItem}
                participants={parsedDSL.participants}
                onUpdateParticipant={handleUpdateParticipant}
                onDeleteParticipant={handleDeleteParticipant}
                onAddMessage={handleAddSequenceMessage}
                onUpdateMessage={handleUpdateMessage}
                onDeleteMessage={handleDeleteMessage}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
                onClose={() => setSelectedItem(null)}
              />
            )}
        </div>

        {isGuideOpen && typeChosen && (
          <GuidePanel
            theme={theme}
            diagramType={diagramType}
            onClose={() => setIsGuideOpen(false)}
            onCopyContext={handleCopyAIContext}
          />
        )}

        {!typeChosen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 40,
              display: 'grid',
              placeItems: 'center',
              background: P.appBg,
            }}
          >
            <StartTypePanel
              theme={theme}
              value={null}
              onPick={handleSelectType}
              onExample={handleUseExample}
            />
          </div>
        )}
      </div>

      <StatusBar theme={theme} countLabel={countLabel} footer={footerLabel} error={errors[0]} />
    </div>
  );
}

export default App;
