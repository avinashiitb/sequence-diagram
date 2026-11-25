import {
  parseFlowchartDSL,
  buildNewFlowNode,
  addNodeToCode,
  insertNodeOnEdgeInCode,
  addEdgeToCode,
  updateEdgeInCode,
  DEFAULT_FLOW_CODE,
} from './utils/flowSync';
import {
  parseSequenceDSL,
  addParticipantToCode,
  addMessageToCode,
} from './utils/sequenceSync';
import {
  applyFlowPositionsToDOM,
  applyOrthogonalSegmentDrag,
  computeOrthogonalFlowEdge,
  getFlowEdgePositionKey,
  parseTranslate,
  getShapeBoxInGroup,
  preprocessFlowchartCode,
} from './renderer';
import { validateAndTransform } from '../validator';
import { extractDsl, toReferenceText } from '../llmparser';

jest.mock('mermaid', () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    parse: jest.fn(),
    render: jest.fn(),
  },
}));

describe('Flowchart edge-to-flow DSL helpers', () => {
  test('creates a connected flow node from a source node edge', () => {
    const parsed = parseFlowchartDSL(DEFAULT_FLOW_CODE);
    const nextStep = buildNewFlowNode(parsed.nodes, 'rect');
    const updated = addNodeToCode(DEFAULT_FLOW_CODE, {
      ...nextStep,
      connectFrom: 'AuthCheck',
      branchLabel: 'Retry',
      arrowType: '-.->',
    });
    const reparsed = parseFlowchartDSL(updated);
    expect(reparsed.nodes.some((n) => n.id === nextStep.id)).toBe(true);
    expect(
      reparsed.edges.some(
        (e) => e.from === 'AuthCheck' && e.to === nextStep.id && e.label === 'Retry' && e.arrowType === '-.->'
      )
    ).toBe(true);
  });

  test('inserts a new step directly onto an existing flow edge', () => {
    const base = `flowchart TD\n    A[Start]\n    B[End]\n    A -->|Go| B\n`;
    const parsed = parseFlowchartDSL(base);
    const mid = buildNewFlowNode(parsed.nodes, 'diamond');
    const updated = insertNodeOnEdgeInCode(base, 0, mid);
    const reparsed = parseFlowchartDSL(updated);
    expect(reparsed.nodes.some((n) => n.id === mid.id)).toBe(true);
    expect(reparsed.edges).toHaveLength(2);
    expect(reparsed.edges[0]).toMatchObject({ from: 'A', to: mid.id, label: 'Go' });
    expect(reparsed.edges[1]).toMatchObject({ from: mid.id, to: 'B' });
  });

  test('connects two existing flow nodes and swaps edge direction', () => {
    const base = `flowchart TD\n    A[First]\n    B[Second]\n`;
    const withEdge = addEdgeToCode(base, { from: 'A', to: 'B', label: 'Next', arrowType: '-->' });
    const swapped = updateEdgeInCode(withEdge, 0, { from: 'B', to: 'A' });
    const reparsed = parseFlowchartDSL(swapped);
    expect(reparsed.edges[0]).toMatchObject({ from: 'B', to: 'A', label: 'Next' });
  });

  test('routes initial unmoved AI & example diagrams orthogonally to the exact middle of node edges', () => {
    const code = `flowchart TD
    Gateway[API Gateway]
    AuthCheck{Is Authenticated?}
    ValidateToken[Validate JWT Token]
    Resp401([401 Unauthorized])
    Gateway --> AuthCheck
    AuthCheck -->|Yes| ValidateToken
    AuthCheck -->|No| Resp401
`;
    const container = document.createElement('div');
    // Simulate Mermaid's off-center / diagonal paths before post-processing (`nodePositions = {}`)
    container.innerHTML = `
      <svg viewBox="0 0 600 500">
        <g data-component-type="flow-node" data-component-id="Gateway" data-node-shape="rect" data-base-x="300" data-base-y="60" data-box-x="-70" data-box-y="-22" data-box-w="140" data-box-h="44" transform="translate(300, 60)"></g>
        <g data-component-type="flow-node" data-component-id="AuthCheck" data-node-shape="diamond" data-base-x="300" data-base-y="200" data-box-x="-65" data-box-y="-65" data-box-w="130" data-box-h="130" transform="translate(300, 200)"></g>
        <g data-component-type="flow-node" data-component-id="ValidateToken" data-node-shape="rect" data-base-x="170" data-base-y="360" data-box-x="-80" data-box-y="-22" data-box-w="160" data-box-h="44" transform="translate(170, 360)"></g>
        <g data-component-type="flow-node" data-component-id="Resp401" data-node-shape="stadium" data-base-x="430" data-base-y="360" data-box-x="-70" data-box-y="-20" data-box-w="140" data-box-h="40" transform="translate(430, 360)"></g>
        <path data-component-type="flow-edge" data-component-index="0" d="M 312 82 C 312 100 300 120 300 135"></path>
        <path data-component-type="flow-edge" data-component-index="1" d="M 267 232 L 170 232 L 170 338"></path>
        <path data-component-type="flow-edge" data-component-index="2" d="M 333 232 L 430 232 L 430 340"></path>
      </svg>
    `;

    // Even with empty nodePositions ({}), all edges must be routed orthogonally from/to exact edge midpoints
    applyFlowPositionsToDOM(container, code, {});
    const paths = Array.from(container.querySelectorAll('path[data-component-type="flow-edge"]'));

    // 1. Gateway bottom-middle (300, 82) -> AuthCheck top-middle (300, 135 - 4 = 131)
    expect(paths[0].getAttribute('d')).toBe('M 300 82 L 300 131');

    // 2. AuthCheck left-middle (300 - 65 = 235, 200) -> L-bend -> ValidateToken top-middle (170, 360 - 22 - 4 = 334)
    expect(paths[1].getAttribute('d')).toMatch(/^M 235 200 /);
    expect(paths[1].getAttribute('d')).toMatch(/ 170 334$/);
    expect(paths[1].getAttribute('d')).not.toContain('C ');

    // 3. AuthCheck right-middle (300 + 65 = 365, 200) -> L-bend -> Resp401 top-middle (430, 360 - 20 - 4 = 336)
    expect(paths[2].getAttribute('d')).toMatch(/^M 365 200 /);
    expect(paths[2].getAttribute('d')).toMatch(/ 430 336$/);
    expect(paths[2].getAttribute('d')).not.toContain('C ');
  });

  test('parses AI inline node declarations and chained arrows cleanly', () => {
    const aiCode = `flowchart TD
    Start(["Client Request"]) --> Check{"Is Valid?"}
    Check -->|Yes| StepA["Process"] --> Done(["200 OK"])
`;
    const parsed = parseFlowchartDSL(aiCode);
    expect(parsed.nodes.map((n) => n.id)).toEqual(['Start', 'Check', 'StepA', 'Done']);
    expect(parsed.nodes.find((n) => n.id === 'Check').shape).toBe('diamond');
    expect(parsed.edges).toHaveLength(3);
    expect(parsed.edges[1]).toMatchObject({ from: 'Check', to: 'StepA', label: 'Yes' });
    expect(parsed.edges[2]).toMatchObject({ from: 'StepA', to: 'Done' });
  });

  test('dynamically updates node transform and connected edge path when dragged', () => {
    const code = `flowchart TD\n    A[Start]\n    B{Decision?}\n    A --> B\n`;
    const container = document.createElement('div');
    container.innerHTML = `
      <svg viewBox="0 0 400 400">
        <g data-component-type="flow-node" data-component-id="A" data-base-x="100" data-base-y="50" data-box-x="-50" data-box-y="-20" data-box-w="100" data-box-h="40" transform="translate(100, 50)"></g>
        <g data-component-type="flow-node" data-component-id="B" data-base-x="100" data-base-y="180" data-box-x="-60" data-box-y="-60" data-box-w="120" data-box-h="120" transform="translate(100, 180)"></g>
        <path data-component-type="flow-edge" data-component-index="0" d="M 100 70 L 100 120"></path>
      </svg>
    `;
    applyFlowPositionsToDOM(container, code, { B: { dx: 140, dy: 40 } });
    const nodeB = container.querySelector('[data-component-id="B"]');
    expect(parseTranslate(nodeB.getAttribute('transform'))).toEqual({ x: 240, y: 220 });
    const edgePath = container.querySelector('path[data-component-type="flow-edge"]');
    // Starts at middle of A's bottom edge (100, 70) and ends at middle of B's top edge (240, 160 - 4 = 156)
    expect(edgePath.getAttribute('d')).toMatch(/^M 100 70 /);
    expect(edgePath.getAttribute('d')).toMatch(/ 240 156$/);
  });

  test('computes exact centered bounds for translated Decision diamond polygon', () => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('transform', 'translate(-85, 85)');
    poly.getBBox = () => ({ x: 0, y: -170, width: 170, height: 170 });
    g.appendChild(poly);

    const box = getShapeBoxInGroup(g, poly);
    expect(box).toEqual({ x: -85, y: -85, width: 170, height: 170 });
  });

  test('updates branch label and line color on flowchart edges and preprocesses cleanly', () => {
    const base = `flowchart TD\n    PermCheck{Has Permissions?}\n    Decision12{Condition?}\n    PermCheck --> Decision12\n`;
    const withLabel = updateEdgeInCode(base, 0, { label: 'Yes' });
    expect(withLabel).toContain('PermCheck -->|Yes| Decision12');

    const withColor = updateEdgeInCode(withLabel, 0, { styles: { color: '#dc2626', labelcolor: '#991b1b' } });
    expect(withColor).toContain('PermCheck -->|Yes| Decision12 [color: #dc2626, labelcolor: #991b1b]');

    const parsed = parseFlowchartDSL(withColor);
    expect(parsed.edges[0]).toMatchObject({
      from: 'PermCheck',
      to: 'Decision12',
      label: 'Yes',
      styles: { color: '#dc2626', labelcolor: '#991b1b' },
    });

    const cleanMermaid = preprocessFlowchartCode(withColor);
    expect(cleanMermaid).toContain('PermCheck -->|Yes| Decision12');
    expect(cleanMermaid).not.toContain('[color:');

    // Verify computeOrthogonalFlowEdge never emits cubic bezier curves
    const route = computeOrthogonalFlowEdge(
      { cx: 100, cy: 50, left: 40, right: 160, top: 25, bottom: 75, w: 120, h: 50, shape: 'rect' },
      { cx: 260, cy: 190, left: 200, right: 320, top: 165, bottom: 215, w: 120, h: 50, shape: 'rect' }
    );
    expect(route.d).not.toContain('C ');
  });

  test('renders draggable segment connectors and allows moving orthogonal line above arrow', () => {
    const code = `flowchart TD
    Auth{Is Authenticated?}
    StepA[Validate Token]
    Other[Fallback]
    Auth -->|Yes| StepA
    Other --> StepA
`;
    const container = document.createElement('div');
    container.innerHTML = `
      <svg viewBox="0 0 600 500">
        <g>
          <g class="edgePaths">
            <path data-component-type="flow-edge" data-component-index="0" d=""></path>
            <path data-component-type="flow-edge" data-component-index="1" d=""></path>
          </g>
          <g class="nodes">
            <g data-component-type="flow-node" data-component-id="Auth" data-node-shape="diamond" data-base-x="320" data-base-y="140" data-box-x="-60" data-box-y="-60" data-box-w="120" data-box-h="120" transform="translate(320, 140)"></g>
            <g data-component-type="flow-node" data-component-id="Other" data-node-shape="rect" data-base-x="80" data-base-y="140" data-box-x="-50" data-box-y="-20" data-box-w="100" data-box-h="40" transform="translate(80, 140)"></g>
            <g data-component-type="flow-node" data-component-id="StepA" data-node-shape="rect" data-base-x="180" data-base-y="320" data-box-x="-70" data-box-y="-22" data-box-w="140" data-box-h="44" transform="translate(180, 320)"></g>
          </g>
          <g class="flow-edge-handles-layer">
            <g class="flow-edge-control-group" data-edge-control-group="0"></g>
            <g class="flow-edge-control-group" data-edge-control-group="1"></g>
          </g>
        </g>
      </svg>
    `;

    applyFlowPositionsToDOM(container, code, {}, {});

    // Verify segment connector handles are created in the top-most handles layer
    const segHandles = container.querySelectorAll('[data-edge-control-group="0"] [data-edge-seg-handle]');
    expect(segHandles.length).toBeGreaterThanOrEqual(2);

    const path0 = container.querySelector('path[data-component-index="0"]');
    const initialPts = JSON.parse(path0.getAttribute('data-ortho-pts'));
    const rectAuth = { cx: 320, cy: 140, left: 260, right: 380, top: 80, bottom: 200, w: 120, h: 120, shape: 'diamond' };
    const rectStepA = { cx: 180, cy: 320, left: 110, right: 250, top: 298, bottom: 342, w: 140, h: 44, shape: 'rect' };

    // Drag the horizontal segment downward so it sits cleanly above StepA's arrow (y = 265)
    const dragged = applyOrthogonalSegmentDrag(
      initialPts,
      0,
      0,
      125,
      rectAuth,
      'left',
      rectStepA,
      'top',
      true
    );
    expect(dragged.interiorPts.some((p) => Math.abs(p.y - 265) < 0.5)).toBe(true);

    // Apply custom edgePositions to DOM and verify every segment remains strictly orthogonal
    const parsed = parseFlowchartDSL(code);
    const edgeKey = getFlowEdgePositionKey(parsed.edges, 0);
    applyFlowPositionsToDOM(container, code, {}, {
      [edgeKey]: {
        sourceSide: dragged.sourceSide,
        targetSide: dragged.targetSide,
        interiorPts: dragged.interiorPts,
      },
    });

    const updatedPts = JSON.parse(path0.getAttribute('data-ortho-pts'));
    for (let i = 0; i < updatedPts.length - 1; i += 1) {
      const sameX = Math.abs(updatedPts[i].x - updatedPts[i + 1].x) < 0.5;
      const sameY = Math.abs(updatedPts[i].y - updatedPts[i + 1].y) < 0.5;
      expect(sameX || sameY).toBe(true);
    }
    // Endpoints remain anchored to middle of Auth left edge (260, 140) and StepA top edge (180, 294)
    expect(updatedPts[0]).toEqual({ x: 260, y: 140 });
    expect(updatedPts[updatedPts.length - 1]).toEqual({ x: 180, y: 294 });
  });
});

describe('Sequence DSL helpers', () => {
  test('adds participants and messages cleanly', () => {
    const r1 = addParticipantToCode('sequenceDiagram\n', 'actor');
    const r2 = addParticipantToCode(r1.code, 'participant');
    const r3 = addMessageToCode(r2.code, {
      from: r1.participant.alias,
      to: r2.participant.alias,
      arrow: '->',
      text: 'Hello',
    });
    const parsed = parseSequenceDSL(r3.code);
    expect(parsed.participants).toHaveLength(2);
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0]).toMatchObject({
      from: r1.participant.alias,
      to: r2.participant.alias,
      text: 'Hello',
    });
  });
});

describe('MCP / LLM Validator & Parser for Flow and Sequence diagrams', () => {
  test('validates fenced LLM flowchart output and strips non-orthogonal curve directives', () => {
    const rawLlmOutput =
      '```mermaid\n%%{init: {"flowchart": {"curve": "basis"}}}%%\ngraph TB\n  Start([Client Request])\n  CallApi[Call login() endpoint] [bg: #eff6ff, border: #3b82f6, color: #1e40af]\n  Start -->|Submit| CallApi [color: #2f6bd6]\n  linkStyle 0 interpolate basis\n```';
    const blocks = validateAndTransform(rawLlmOutput);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('sequence-diagram');
    expect(blocks[0].data.diagramType).toBe('flow');
    expect(blocks[0].data.typeChosen).toBe(true);
    expect(blocks[0].data.code).toContain('flowchart TD');
    expect(blocks[0].data.code).toContain('CallApi["Call login() endpoint"]');
    expect(blocks[0].data.code).not.toContain('interpolate basis');
    expect(blocks[0].data.code).not.toContain('curve');

    expect(extractDsl(blocks)).toContain('Start -->|Submit| CallApi [color: #2f6bd6]');
    expect(toReferenceText(blocks)).toContain('[Flow Diagram (Mermaid Flowchart)');
  });
});
