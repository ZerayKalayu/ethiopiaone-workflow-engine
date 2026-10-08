/**
 * Ready-to-run example definition for the dashboard "Load Example" action.
 *
 * This is the passport scenario verified end to end: a receptionist user task
 * bound to a form by key (`PASSPORT_INTAKE`), a business-rule task that prices
 * the application through the passport fee decision (`Decision_ServiceFee`,
 * carried by the DMN example - File > Open DMN Example), and an exclusive
 * gateway that routes on the `docValid` variable to either the reviewer
 * (approve path) or a reject email. No default flow is set, so running it
 * without `docValid` demonstrates the engine's stall/incident behavior at the
 * gateway.
 *
 * The XML matches the custom engine's parser expectations:
 * - `ethio:userTask candidateGroups="..."` suspension
 * - `<ethio:formDefinition formKey="..."/>` form binding (key-only is the D4 shape)
 * - `<ethio:calledDecision decisionId="..." decisionRef="..." resultVariable="..."/>`
 * - `ethio:taskDefinition type="..."` + `ethio:taskHeaders/ethio:header` (the reject email)
 * - `<bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">= ...`
 */
export const PASSPORT_EXAMPLE_PROCESS_ID = "passport-example-review";
export const PASSPORT_EXAMPLE_NAME = "Passport Application Review";

export function buildPassportExampleXml(
  processId: string,
  processName = PASSPORT_EXAMPLE_NAME,
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                  xmlns:omgdc="http://www.omg.org/spec/DD/20100524/DC"
                  xmlns:omgdi="http://www.omg.org/spec/DD/20100524/DI"
                  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
                  xmlns:ethio="https://ethiopiaone.io/schema/1.0/bpmn"
                  id="Definitions_${processId}"
                  targetNamespace="https://ethiopiaone.io/schema/1.0/bpmn">
  <bpmn:process id="${processId}" name="${escapeXml(processName)}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Start">
      <bpmn:outgoing>Flow_1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="UserTask_1" name="Receive Application">
      <bpmn:extensionElements>
        <ethio:userTask candidateGroups="RECEPTIONIST" />
        <ethio:formDefinition formKey="PASSPORT_INTAKE" />
      </bpmn:extensionElements>
      <bpmn:incoming>Flow_1</bpmn:incoming>
      <bpmn:outgoing>Flow_2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:businessRuleTask id="FeeTask_1" name="Determine Service Fee">
      <bpmn:extensionElements>
        <ethio:calledDecision decisionId="Decision_ServiceFee" decisionRef="PassportServiceFee_Definitions" resultVariable="serviceFee" />
      </bpmn:extensionElements>
      <bpmn:incoming>Flow_2</bpmn:incoming>
      <bpmn:outgoing>Flow_3</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:exclusiveGateway id="ExclusiveGateway_1" name="Documents valid?">
      <bpmn:incoming>Flow_3</bpmn:incoming>
      <bpmn:outgoing>Flow_4</bpmn:outgoing>
      <bpmn:outgoing>Flow_5</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="UserTask_2" name="Review Application">
      <bpmn:extensionElements>
        <ethio:userTask candidateGroups="REVIEWER" />
      </bpmn:extensionElements>
      <bpmn:incoming>Flow_4</bpmn:incoming>
      <bpmn:outgoing>Flow_6</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="ServiceTask_2" name="Send Document Rejection Email">
      <bpmn:extensionElements>
        <ethio:taskDefinition type="send-email">
          <ethio:taskHeaders>
            <ethio:header key="emailType" value="application-docs-rejected" />
          </ethio:taskHeaders>
        </ethio:taskDefinition>
      </bpmn:extensionElements>
      <bpmn:incoming>Flow_5</bpmn:incoming>
      <bpmn:outgoing>Flow_7</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:endEvent id="EndEvent_1" name="Approved">
      <bpmn:incoming>Flow_6</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:endEvent id="EndEvent_2" name="Rejected">
      <bpmn:incoming>Flow_7</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="UserTask_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="UserTask_1" targetRef="FeeTask_1" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="FeeTask_1" targetRef="ExclusiveGateway_1" />
    <bpmn:sequenceFlow id="Flow_4" sourceRef="ExclusiveGateway_1" targetRef="UserTask_2">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">= docValid = true</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_5" sourceRef="ExclusiveGateway_1" targetRef="ServiceTask_2">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">= docValid = false</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_6" sourceRef="UserTask_2" targetRef="EndEvent_1" />
    <bpmn:sequenceFlow id="Flow_7" sourceRef="ServiceTask_2" targetRef="EndEvent_2" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${processId}">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <omgdc:Bounds x="152" y="102" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="UserTask_1_di" bpmnElement="UserTask_1">
        <omgdc:Bounds x="240" y="80" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="FeeTask_1_di" bpmnElement="FeeTask_1">
        <omgdc:Bounds x="392" y="80" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="ExclusiveGateway_1_di" bpmnElement="ExclusiveGateway_1">
        <omgdc:Bounds x="544" y="102" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="UserTask_2_di" bpmnElement="UserTask_2">
        <omgdc:Bounds x="640" y="30" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="ServiceTask_2_di" bpmnElement="ServiceTask_2">
        <omgdc:Bounds x="640" y="150" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1">
        <omgdc:Bounds x="798" y="52" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_2_di" bpmnElement="EndEvent_2">
        <omgdc:Bounds x="798" y="172" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">
        <omgdi:waypoint x="188" y="120" />
        <omgdi:waypoint x="240" y="120" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2">
        <omgdi:waypoint x="340" y="120" />
        <omgdi:waypoint x="392" y="120" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3">
        <omgdi:waypoint x="492" y="120" />
        <omgdi:waypoint x="544" y="120" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4">
        <omgdi:waypoint x="569" y="102" />
        <omgdi:waypoint x="569" y="70" />
        <omgdi:waypoint x="640" y="70" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5">
        <omgdi:waypoint x="569" y="152" />
        <omgdi:waypoint x="569" y="190" />
        <omgdi:waypoint x="640" y="190" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_6_di" bpmnElement="Flow_6">
        <omgdi:waypoint x="740" y="70" />
        <omgdi:waypoint x="798" y="70" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_7_di" bpmnElement="Flow_7">
        <omgdi:waypoint x="740" y="190" />
        <omgdi:waypoint x="798" y="190" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}