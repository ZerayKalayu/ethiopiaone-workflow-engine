/**
 * Ready-to-run example definition for the dashboard "Open DMN Example" action.
 *
 * The passport service-fee table: the decision the passport BPMN example calls
 * through its business rule task, and the same table the backend ships as
 * `Passport_Service_Fee.dmn` (UNIQUE, three string inputs, twenty-four rules).
 *
 * The ids are fixed rather than derived from the name: `Decision_ServiceFee`
 * and `PassportServiceFee_Definitions` are exactly what
 * `<ethio:calledDecision decisionId="..." decisionRef="..."/>` in the BPMN
 * example references, and what the engine resolves against the DMN store - a
 * slugified title would break the reference this example exists to carry.
 *
 * The XML is the backend's own file verbatim, so what the modeler opens, what
 * the package deploys and what the engine evaluates are one document. It keeps
 * the input data, information requirements and DMNDI layout: the OMG DMN 1.3
 * namespaces (`https://www.omg.org/spec/DMN/20191111/MODEL/` et al) are what
 * dmn-js / dmn-moddle parse, and the diagram interchange renders the DRD view.
 */

export const DMN_EXAMPLE_NAME = "Passport Service Fee";
export const DMN_EXAMPLE_DEFINITIONS_ID = "PassportServiceFee_Definitions";

export function buildDmnExampleXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"
             xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/"
             xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/"
             xmlns:di="http://www.omg.org/spec/DMN/20180521/DI/"
             xmlns:camunda="http://camunda.org/schema/1.0/dmn"
             id="PassportServiceFee_Definitions"
             name="ICS Passport Service Fee"
             namespace="http://ics.gov.et/dmn/passport"
             exporter="Camunda Modeler"
             exporterVersion="5.0.0">

  <!-- ==================== INPUT DATA ==================== -->
  <inputData id="InputData_ApplicationType" name="Application Type">
    <variable id="Var_ApplicationType" name="applicationType" typeRef="string"/>
  </inputData>

  <inputData id="InputData_Reason" name="Reason">
    <variable id="Var_Reason" name="reason" typeRef="string"/>
  </inputData>

  <inputData id="InputData_ProcessingOption" name="Processing Option">
    <variable id="Var_ProcessingOption" name="processingOption" typeRef="string"/>
  </inputData>

  <!-- ==================== DECISION: Service Fee ==================== -->
  <decision id="Decision_ServiceFee" name="Determine Passport Service Fee">
    <variable id="Var_ServiceFee" name="serviceFee" typeRef="number"/>
    
    <informationRequirement id="InfoReq_AppType">
      <requiredInput href="#InputData_ApplicationType"/>
    </informationRequirement>
    <informationRequirement id="InfoReq_Reason">
      <requiredInput href="#InputData_Reason"/>
    </informationRequirement>
    <informationRequirement id="InfoReq_ProcOption">
      <requiredInput href="#InputData_ProcessingOption"/>
    </informationRequirement>

    <decisionTable id="DecisionTable_ServiceFee" hitPolicy="UNIQUE">
      <input id="Input_ApplicationType" label="Application Type">
        <inputExpression id="InputExpr_AppType" typeRef="string">
          <text>applicationType</text>
        </inputExpression>
      </input>
      <input id="Input_Reason" label="Reason">
        <inputExpression id="InputExpr_Reason" typeRef="string">
          <text>reason</text>
        </inputExpression>
      </input>
      <input id="Input_ProcessingOption" label="Processing Option">
        <inputExpression id="InputExpr_ProcOption" typeRef="string">
          <text>processingOption</text>
        </inputExpression>
      </input>

      <output id="Output_ServiceFee" label="Service Fee (ETB)" name="serviceFee" typeRef="number"/>

      <!-- NEW PASSPORT -->
      <rule id="Rule_New_Normal">
        <inputEntry id="In_New_Normal_1"><text>"NEW PASSPORT"</text></inputEntry>
        <inputEntry id="In_New_Normal_2"><text>-</text></inputEntry>
        <inputEntry id="In_New_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_New_Normal"><text>5000</text></outputEntry>
      </rule>
      <rule id="Rule_New_2Days">
        <inputEntry id="In_New_2Days_1"><text>"NEW PASSPORT"</text></inputEntry>
        <inputEntry id="In_New_2Days_2"><text>-</text></inputEntry>
        <inputEntry id="In_New_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_New_2Days"><text>25000</text></outputEntry>
      </rule>
      <rule id="Rule_New_5Days">
        <inputEntry id="In_New_5Days_1"><text>"NEW PASSPORT"</text></inputEntry>
        <inputEntry id="In_New_5Days_2"><text>-</text></inputEntry>
        <inputEntry id="In_New_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_New_5Days"><text>20000</text></outputEntry>
      </rule>

      <!-- RENEWAL - EXPIRED -->
      <rule id="Rule_Ren_Exp_Normal">
        <inputEntry id="In_Ren_Exp_Normal_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_Normal_2"><text>"EXPIRED"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Ren_Exp_Normal"><text>5000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_Exp_2Days">
        <inputEntry id="In_Ren_Exp_2Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_2Days_2"><text>"EXPIRED"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_Exp_2Days"><text>25000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_Exp_5Days">
        <inputEntry id="In_Ren_Exp_5Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_5Days_2"><text>"EXPIRED"</text></inputEntry>
        <inputEntry id="In_Ren_Exp_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_Exp_5Days"><text>20000</text></outputEntry>
      </rule>

      <!-- RENEWAL - PAGE_RUNOUT -->
      <rule id="Rule_Ren_PR_Normal">
        <inputEntry id="In_Ren_PR_Normal_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_PR_Normal_2"><text>"PAGE_RUNOUT"</text></inputEntry>
        <inputEntry id="In_Ren_PR_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Ren_PR_Normal"><text>5000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_PR_2Days">
        <inputEntry id="In_Ren_PR_2Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_PR_2Days_2"><text>"PAGE_RUNOUT"</text></inputEntry>
        <inputEntry id="In_Ren_PR_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_PR_2Days"><text>25000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_PR_5Days">
        <inputEntry id="In_Ren_PR_5Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_PR_5Days_2"><text>"PAGE_RUNOUT"</text></inputEntry>
        <inputEntry id="In_Ren_PR_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_PR_5Days"><text>20000</text></outputEntry>
      </rule>

      <!-- RENEWAL - EXPIRED_WITH_CORRECTION -->
      <rule id="Rule_Ren_EWC_Normal">
        <inputEntry id="In_Ren_EWC_Normal_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_Normal_2"><text>"EXPIRED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Ren_EWC_Normal"><text>12500</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_EWC_2Days">
        <inputEntry id="In_Ren_EWC_2Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_2Days_2"><text>"EXPIRED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_EWC_2Days"><text>32500</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_EWC_5Days">
        <inputEntry id="In_Ren_EWC_5Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_5Days_2"><text>"EXPIRED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_EWC_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_EWC_5Days"><text>27500</text></outputEntry>
      </rule>

      <!-- RENEWAL - VALID_AND_DAMAGED -->
      <rule id="Rule_Ren_VAD_Normal">
        <inputEntry id="In_Ren_VAD_Normal_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_Normal_2"><text>"VALID_AND_DAMAGED"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Ren_VAD_Normal"><text>13000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_VAD_2Days">
        <inputEntry id="In_Ren_VAD_2Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_2Days_2"><text>"VALID_AND_DAMAGED"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_VAD_2Days"><text>33000</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_VAD_5Days">
        <inputEntry id="In_Ren_VAD_5Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_5Days_2"><text>"VALID_AND_DAMAGED"</text></inputEntry>
        <inputEntry id="In_Ren_VAD_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_VAD_5Days"><text>28000</text></outputEntry>
      </rule>

      <!-- RENEWAL - DAMAGED_WITH_CORRECTION -->
      <rule id="Rule_Ren_DWC_Normal">
        <inputEntry id="In_Ren_DWC_Normal_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_Normal_2"><text>"DAMAGED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Ren_DWC_Normal"><text>20500</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_DWC_2Days">
        <inputEntry id="In_Ren_DWC_2Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_2Days_2"><text>"DAMAGED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_DWC_2Days"><text>40500</text></outputEntry>
      </rule>
      <rule id="Rule_Ren_DWC_5Days">
        <inputEntry id="In_Ren_DWC_5Days_1"><text>"RENEWAL"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_5Days_2"><text>"DAMAGED_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_Ren_DWC_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Ren_DWC_5Days"><text>35500</text></outputEntry>
      </rule>

      <!-- LOST PASSPORT - LOST -->
      <rule id="Rule_Lost_Normal">
        <inputEntry id="In_Lost_Normal_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_Lost_Normal_2"><text>"LOST"</text></inputEntry>
        <inputEntry id="In_Lost_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_Lost_Normal"><text>13000</text></outputEntry>
      </rule>
      <rule id="Rule_Lost_2Days">
        <inputEntry id="In_Lost_2Days_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_Lost_2Days_2"><text>"LOST"</text></inputEntry>
        <inputEntry id="In_Lost_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_Lost_2Days"><text>33000</text></outputEntry>
      </rule>
      <rule id="Rule_Lost_5Days">
        <inputEntry id="In_Lost_5Days_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_Lost_5Days_2"><text>"LOST"</text></inputEntry>
        <inputEntry id="In_Lost_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_Lost_5Days"><text>28000</text></outputEntry>
      </rule>

      <!-- LOST PASSPORT - LOST_WITH_CORRECTION -->
      <rule id="Rule_LostCorr_Normal">
        <inputEntry id="In_LostCorr_Normal_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_LostCorr_Normal_2"><text>"LOST_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_LostCorr_Normal_3"><text>"NORMAL"</text></inputEntry>
        <outputEntry id="Out_LostCorr_Normal"><text>20500</text></outputEntry>
      </rule>
      <rule id="Rule_LostCorr_2Days">
        <inputEntry id="In_LostCorr_2Days_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_LostCorr_2Days_2"><text>"LOST_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_LostCorr_2Days_3"><text>"2 DAYS"</text></inputEntry>
        <outputEntry id="Out_LostCorr_2Days"><text>40500</text></outputEntry>
      </rule>
      <rule id="Rule_LostCorr_5Days">
        <inputEntry id="In_LostCorr_5Days_1"><text>"LOST PASSPORT"</text></inputEntry>
        <inputEntry id="In_LostCorr_5Days_2"><text>"LOST_WITH_CORRECTION"</text></inputEntry>
        <inputEntry id="In_LostCorr_5Days_3"><text>"5 DAYS"</text></inputEntry>
        <outputEntry id="Out_LostCorr_5Days"><text>35500</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>

  <!-- ==================== DMNDI (Diagram layout) ==================== -->
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_1">
      <dmndi:DMNShape id="Shape_Decision_ServiceFee" dmnElementRef="Decision_ServiceFee">
        <dc:Bounds height="80" width="180" x="400" y="200"/>
      </dmndi:DMNShape>
      <dmndi:DMNShape id="Shape_Input_AppType" dmnElementRef="InputData_ApplicationType">
        <dc:Bounds height="45" width="125" x="100" y="80"/>
      </dmndi:DMNShape>
      <dmndi:DMNShape id="Shape_Input_Reason" dmnElementRef="InputData_Reason">
        <dc:Bounds height="45" width="125" x="100" y="200"/>
      </dmndi:DMNShape>
      <dmndi:DMNShape id="Shape_Input_ProcOption" dmnElementRef="InputData_ProcessingOption">
        <dc:Bounds height="45" width="125" x="100" y="320"/>
      </dmndi:DMNShape>

      <dmndi:DMNEdge id="Edge_AppType" dmnElementRef="InfoReq_AppType">
        <di:waypoint x="225" y="102"/>
        <di:waypoint x="400" y="220"/>
      </dmndi:DMNEdge>
      <dmndi:DMNEdge id="Edge_Reason" dmnElementRef="InfoReq_Reason">
        <di:waypoint x="225" y="222"/>
        <di:waypoint x="400" y="240"/>
      </dmndi:DMNEdge>
      <dmndi:DMNEdge id="Edge_ProcOption" dmnElementRef="InfoReq_ProcOption">
        <di:waypoint x="225" y="342"/>
        <di:waypoint x="400" y="260"/>
      </dmndi:DMNEdge>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;
}

/** Lowercase id-safe slug (used for XML ids and form keys, which cannot contain spaces). */
export function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
