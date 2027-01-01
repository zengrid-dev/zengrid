import ts from 'typescript';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { root } from './versions.mjs';

function objectMap(literal, read) {
  assert.ok(ts.isObjectLiteralExpression(literal));
  return Object.fromEntries(literal.properties.map((p) => [p.name.text, read(p.initializer)]));
}

function eventMap(program, file, name) {
  const source = program.getSourceFile(resolve(root, file));
  const statement = source.statements
    .filter(ts.isVariableStatement)
    .flatMap((s) => s.declarationList.declarations)
    .find((d) => d.name.getText() === name);
  let node = statement.initializer;
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression;
  return objectMap(node, (value) => value.text);
}

// Follow the actual Core event -> wrapper property -> Angular output alias chain.
export function eventBindings(program, events, props) {
  const angular = eventMap(program, 'packages/angular/src/lib/utils/event-map.ts', 'EVENT_MAP');
  const react = eventMap(program, 'packages/core/src/adapter/event-map.ts', 'EVENT_PROP_MAP');
  const file = resolve(root, 'packages/angular/src/lib/components/zen-grid-events.ts');
  const directive = program.getSourceFile(file).statements.find(ts.isClassDeclaration);
  const outputs = new Map();
  for (const member of directive.members.filter(ts.isPropertyDeclaration)) {
    const call = member.initializer;
    if (!call || !ts.isCallExpression(call) || call.expression.getText() !== 'output') continue;
    const name = member.name.getText();
    const alias = call.arguments.length ? objectMap(call.arguments[0], (v) => v.text).alias : undefined;
    outputs.set(name, { alias: alias ?? name, event: call.typeArguments[0].indexType.literal.text });
  }
  const method = directive.members.find((m) => m.name.getText() === 'buildOutputMap');
  const mapping = objectMap(method.body.statements.find(ts.isReturnStatement).expression, (v) => v.name.text);
  return Object.fromEntries(
    events.map((event) => {
      assert.ok(props.includes(react[event]), 'Missing React callback for ' + event);
      const output = outputs.get(mapping[angular[event]]);
      assert.equal(output?.event, event, 'Missing or miswired Angular output for ' + event);
      return [event, { angular: output.alias, react: react[event] }];
    })
  );
}
