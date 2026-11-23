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

  test('dynamically updates node transform and connected edge path when dragged', () => {
    const code = `flowchart TD\n    A[Start]\n    B{Decision?}\n    A --> B\n`;
    const container = document.createElement('div');
    container.innerHTML = `
      <svg viewBox="0 0 400 400">
        <g data-component-type="flow-node" data-component-id="A" data-base-x="100" data-base-y="50" data-box-x="-50" data-box-y="-20" data-box-w="100" data-box-h="40" transform="translate(100, 50)"></g>
        <g data-component-type="flow-node" data-component-id="B" data-base-x="100" data-base-y="180" data-box-x="-60" data-box-y="-60" data-box-w="120" data-box-h="120" transform="translate(100, 180)"></g>
        <path data-component-type="flow-edge" data-component-index="0" data-orig-d="M 100 70 L 100 120" d="M 100 70 L 100 120"></path>
      </svg>
    `;
    applyFlowPositionsToDOM(container, code, { B: { dx: 140, dy: 40 } });
    const nodeB = container.querySelector('[data-component-id="B"]');
    expect(parseTranslate(nodeB.getAttribute('transform'))).toEqual({ x: 240, y: 220 });
    const edgePath = container.querySelector('path[data-component-type="flow-edge"]');
    expect(edgePath.getAttribute('d')).not.toBe('M 100 70 L 100 120');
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
  test('validates fenced LLM flowchart output into flow diagram block with typeChosen', () => {
    const rawLlmOutput =
      '```mermaid\ngraph TB\n  Start([Client Request])\n  CallApi[Call login() endpoint] [bg: #eff6ff, border: #3b82f6, color: #1e40af]\n  Start -->|Submit| CallApi [color: #2f6bd6]\n```';
    const blocks = validateAndTransform(rawLlmOutput);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('sequence-diagram');
    expect(blocks[0].data.diagramType).toBe('flow');
    expect(blocks[0].data.typeChosen).toBe(true);
    expect(blocks[0].data.code).toContain('flowchart TD');
    expect(blocks[0].data.code).toContain('CallApi["Call login() endpoint"]');

    expect(extractDsl(blocks)).toContain('Start -->|Submit| CallApi [color: #2f6bd6]');
    expect(toReferenceText(blocks)).toContain('[Flow Diagram (Mermaid Flowchart)');
  });
});
