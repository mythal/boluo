use crate::components::{ComponentPayload, ComponentRef};
use compact_str::CompactString;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(untagged)]
pub enum Href {
    Link(String),
    Position(Span),
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type, Copy)]
pub struct Span {
    pub start: i32,
    pub len: i32,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum ChildText {
    Text(Span),
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct LinkEntity {
    #[serde(flatten)]
    pub span: Span,
    pub href: Href,
    pub child: ChildText,
    #[serde(default)]
    pub title: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct ExprEntity {
    #[serde(flatten)]
    pub span: Span,
    pub node: ExprNode,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ComponentSnapshot {
    pub component: ComponentRef,
    #[specta(type = String)]
    pub display_name: CompactString,
    pub payload: ComponentPayload,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ComponentChangePreview {
    pub component: ComponentRef,
    #[specta(type = String)]
    pub display_name: CompactString,
    pub before: Option<ComponentPayload>,
    pub after: Option<ComponentPayload>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum ComponentReport {
    Snapshot { items: Vec<ComponentSnapshot> },
    // Resolve values from the message's committed effects.
    Change { items: Vec<ComponentRef> },
    ChangePreview { items: Vec<ComponentChangePreview> },
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct ComponentReportEntity {
    #[serde(flatten)]
    pub span: Span,
    pub report: ComponentReport,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct SpanWithChild {
    #[serde(flatten)]
    pub span: Span,
    pub child: ChildText,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum Entity {
    Text(Span),
    Link(LinkEntity),
    Code(SpanWithChild),
    CodeBlock(SpanWithChild),
    Strong(SpanWithChild),
    Emphasis(SpanWithChild),
    StrongEmphasis(SpanWithChild),
    Strike(SpanWithChild),
    Spoiler(SpanWithChild),
    Expr(ExprEntity),
    ComponentReport(ComponentReportEntity),
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, specta::Type)]
#[serde(tag = "type")]
#[non_exhaustive]
pub enum ExprNode {
    Roll(Roll),
    Binary(Binary),
    Variable {
        #[specta(type = String)]
        name: CompactString,
        value: f64,
    },
    Num {
        value: f64,
    },
    Max {
        node: RollNode,
    },
    Min {
        node: RollNode,
    },
    SubExpr {
        node: Box<ExprNode>,
        /// Name of the preset this expression came from, for display only.
        #[serde(default)]
        #[specta(type = Option<String>)]
        name: Option<CompactString>,
    },
    #[specta(type = CocRoll)]
    CocRoll(Box<CocRoll>),
    #[specta(type = DicePool)]
    DicePool(Box<DicePool>),
    #[specta(type = CountRoll)]
    CountRoll(Box<CountRoll>),
    #[specta(type = ScriptRoll)]
    ScriptRoll(Box<ScriptRoll>),
    FateRoll,
    Repeat(Repeat),
    #[default]
    Unknown,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum RollNode {
    Roll(Roll),
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, specta::Type)]
#[serde(tag = "type")]
pub enum PureExprNode {
    Binary(PureBinary),
    Variable {
        #[specta(type = String)]
        name: CompactString,
        value: f64,
    },
    Num {
        value: f64,
    },
    SubExpr {
        node: Box<PureExprNode>,
    },
    Repeat(PureRepeat),
    #[default]
    Unknown,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DicePool {
    counter: i32,
    face: i32,
    min: i32,
    addition: i32,
    #[serde(default)]
    critical: Option<i32>,
    #[serde(default)]
    fumble: Option<i32>,
}

/// A dice pool scored die by die. The scores of every matching rule add up.
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct CountRoll {
    counter: PureExprNode,
    face: i32,
    /// A die showing at least this value adds another die. 0 never adds dice.
    again: i32,
    rules: Vec<CountRule>,
    /// Name of the preset this roll came from, for display only.
    #[serde(default)]
    #[specta(type = Option<String>)]
    name: Option<CompactString>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct CountRule {
    op: CountRuleOp,
    value: PureExprNode,
    /// 1, -1, or 0 to only mark and count the die.
    score: i8,
}

#[derive(Debug, Serialize, Deserialize, Clone, Copy, specta::Type)]
pub enum CountRuleOp {
    #[serde(rename = "=")]
    Equal,
    #[serde(rename = "!=")]
    NotEqual,
    #[serde(rename = ">")]
    Greater,
    #[serde(rename = "<")]
    Less,
    #[serde(rename = ">=")]
    GreaterOrEqual,
    #[serde(rename = "<=")]
    LessOrEqual,
}

/// A roll computed by a script. The script and what it reads never change.
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRoll {
    #[specta(type = String)]
    name: CompactString,
    /// Decides what scripts can do, and their limits.
    api_version: u32,
    script_asset_id: Uuid,
    args: Vec<ScriptArg>,
    /// The declared states, with their values when the message was sent.
    states: Vec<ScriptState>,
}

/// An argument of a script. Scripts get the value of a number, but roll dice themselves.
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ScriptArg {
    Number {
        #[specta(type = String)]
        name: CompactString,
        value: PureExprNode,
    },
    Dice {
        #[specta(type = String)]
        name: CompactString,
        value: DiceExprNode,
    },
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct ScriptState {
    #[specta(type = String)]
    name: CompactString,
    value: f64,
}

/// An expression that may roll dice, given to a script.
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum DiceExprNode {
    Binary(DiceBinary),
    Variable {
        #[specta(type = String)]
        name: CompactString,
        value: f64,
    },
    Num {
        value: f64,
    },
    SubExpr {
        node: Box<DiceExprNode>,
    },
    Roll(Roll),
    FateRoll,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct DiceBinary {
    l: Box<DiceExprNode>,
    r: Box<DiceExprNode>,
    op: Operator,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Repeat {
    node: Box<ExprNode>,
    count: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PureRepeat {
    node: Box<PureExprNode>,
    count: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct CocRoll {
    sub_type: CocRollSubType,
    #[serde(default)]
    target: Option<Box<PureExprNode>>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RollFilterType {
    Low,
    High,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct Roll {
    face: i32,
    counter: i32,
    #[serde(default)]
    filter: Option<(RollFilterType, i32)>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
enum Operator {
    #[serde(rename = "+")]
    Plus,
    #[serde(rename = "-")]
    Minus,
    #[serde(rename = "×")]
    Multiply,
    #[serde(rename = "÷")]
    Divide,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, specta::Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
#[allow(non_camel_case_types)]
enum CocRollSubType {
    #[default]
    Normal,
    Bonus,
    Bonus_2,
    Penalty,
    Penalty_2,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct Binary {
    l: Box<ExprNode>,
    r: Box<ExprNode>,
    op: Operator,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct PureBinary {
    l: Box<PureExprNode>,
    r: Box<PureExprNode>,
    op: Operator,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
#[non_exhaustive]
pub enum EvaluatedExprNode {
    Roll(RollResult),
    Binary(BinaryResult),
    Variable {
        #[specta(type = String)]
        name: CompactString,
        value: f64,
    },
    Num {
        value: f64,
    },
    Max {
        node: RollResultNode,
        value: f64,
    },
    Min {
        node: RollResultNode,
        value: f64,
    },
    SubExpr(SubExprResult),
    CocRoll(CocRollResult),
    FateRoll(FateResult),
    DicePool(DicePoolResult),
    CountRoll(CountRollResult),
    ScriptRoll(ScriptRollResult),
    Repeat(RepeatResult),
    Unknown {
        value: f64,
    },
}

impl Default for EvaluatedExprNode {
    fn default() -> Self {
        EvaluatedExprNode::Unknown { value: 0.0 }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct DicePoolResult {
    #[serde(flatten)]
    roll: DicePool,
    value: f64,
    values: Vec<f64>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct CountRollResult {
    #[serde(flatten)]
    roll: CountRoll,
    /// The requested number of starting dice, before the limit.
    counter_value: f64,
    /// In the same order as `rules`.
    rule_results: Vec<CountRuleResult>,
    /// The starting dice, followed by each round of added dice.
    rounds: Vec<Vec<CountDie>>,
    /// The roll stopped while more dice were still to be added.
    added_dice_limited: bool,
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct CountRuleResult {
    value: f64,
    /// How many dice match the rule.
    count: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct CountDie {
    value: f64,
    score: i32,
    marked: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct ScriptRollResult {
    #[serde(flatten)]
    roll: ScriptRoll,
    /// Seeds the dice of the script. Taken from the sequence of the message.
    seed: Vec<u32>,
    /// Not a number until the script has run.
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct CocRollResult {
    #[serde(flatten)]
    roll: CocRoll,
    #[serde(default)]
    target_value: Option<f64>,
    value: f64,
    rolled: f64,
    modifiers: Vec<f64>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SubExprResult {
    node: Box<ExprNode>,
    #[serde(default)]
    #[specta(type = Option<String>)]
    name: Option<CompactString>,
    evaluated_node: Box<EvaluatedExprNode>,
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct FateResult {
    value: u16,
    values: (u8, u8, u8, u8),
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct RepeatResult {
    #[serde(flatten)]
    repeat: Repeat,
    evaluated: Vec<EvaluatedExprNode>,
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct BinaryResult {
    op: Operator,
    l: Box<EvaluatedExprNode>,
    r: Box<EvaluatedExprNode>,
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct RollResult {
    #[serde(flatten)]
    roll: Roll,
    values: Vec<f64>,
    #[serde(default)]
    filtered: Option<Vec<f64>>,
    value: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum RollResultNode {
    Roll(RollResult),
}

#[cfg(test)]
mod tests {
    use super::ExprNode;

    #[test]
    fn component_report_entities_round_trip() {
        let component = serde_json::json!({
            "scopeId": "00000000-0000-0000-0000-000000000002",
            "entryId": "00000000-0000-0000-0000-000000000001",
            "key": "hp", "componentType": "core/counter"
        });
        let text_component = serde_json::json!({
            "scopeId": "00000000-0000-0000-0000-000000000002",
            "entryId": null, "key": "description", "componentType": "example/text"
        });
        let counter = serde_json::json!({"payloadType": "JSON", "schemaVersion": 1, "data": {"value": 9, "min": -5, "max": 20}});
        let text = serde_json::json!({"payloadType": "JSON", "schemaVersion": 2, "data": {"text": "Hello"}});
        let asset = serde_json::json!({"payloadType": "ASSET", "assetId": "00000000-0000-0000-0000-000000000003"});
        for report in [
            serde_json::json!({"type": "Snapshot", "items": [
                {"component": component, "displayName": "血量", "payload": counter},
                {"component": text_component, "displayName": "Description", "payload": text}
            ]}),
            serde_json::json!({"type": "Change", "items": [component, text_component]}),
            serde_json::json!({"type": "ChangePreview", "items": [
                {"component": component, "displayName": "血量", "before": counter, "after": null},
                {"component": text_component, "displayName": "Description", "before": null, "after": text}
            ]}),
            serde_json::json!({"type": "Snapshot", "items": [
                {"component": component, "displayName": "Portrait", "payload": asset}
            ]}),
        ] {
            let json = serde_json::json!({"type": "ComponentReport", "start": 0, "len": 8, "report": report});
            let entity: super::Entity = serde_json::from_value(json.clone()).unwrap();
            assert_eq!(serde_json::to_value(entity).unwrap(), json);
        }
    }

    #[test]
    fn count_roll_round_trips() {
        let strength = serde_json::json!({ "type": "Variable", "name": "力量", "value": 3.0 });
        let rules: Vec<_> = [
            ("=", 1),
            ("!=", -1),
            (">", 0),
            ("<", 1),
            (">=", 1),
            ("<=", 1),
        ]
        .into_iter()
        .map(|(op, score)| {
            serde_json::json!({
                "op": op, "value": { "type": "Num", "value": 7.0 }, "score": score
            })
        })
        .collect();
        let json = serde_json::json!({
            "type": "CountRoll", "counter": strength, "face": 10, "again": 0,
            "rules": rules, "name": "共鸣判定"
        });
        let node: ExprNode = serde_json::from_value(json.clone()).unwrap();
        assert_eq!(serde_json::to_value(node).unwrap(), json);
    }

    #[test]
    fn script_rolls_round_trip() {
        let json = serde_json::json!({
            "type": "ScriptRoll",
            "name": "理智检定",
            "apiVersion": 1,
            "scriptAssetId": "00000000-0000-0000-0000-000000000001",
            "args": [
                { "name": "成功", "type": "number", "value": {
                    "type": "Binary", "op": "+",
                    "l": { "type": "Num", "value": 1.0 },
                    "r": { "type": "Variable", "name": "力量", "value": 3.0 }
                } },
                { "name": "失败", "type": "dice", "value": { "type": "SubExpr", "node": {
                    "type": "Binary", "op": "-",
                    "l": { "type": "Roll", "counter": 2, "face": 6, "filter": ["HIGH", 1] },
                    "r": { "type": "FateRoll" }
                } } }
            ],
            "states": [{ "name": "san", "value": 60.0 }]
        });
        let node: ExprNode = serde_json::from_value(json.clone()).unwrap();
        assert_eq!(serde_json::to_value(node).unwrap(), json);
    }

    #[test]
    fn only_dice_arguments_of_a_script_may_contain_dice() {
        let is_accepted = |arg_type: &str| {
            let json = serde_json::json!({
                "type": "ScriptRoll",
                "name": "伤害",
                "apiVersion": 1,
                "scriptAssetId": "00000000-0000-0000-0000-000000000001",
                "args": [{ "name": "骰", "type": arg_type, "value": {
                    "type": "Roll", "counter": 1, "face": 6
                } }],
                "states": []
            });
            serde_json::from_value::<ExprNode>(json).is_ok()
        };
        assert!(is_accepted("dice"));
        assert!(!is_accepted("number"));
    }

    #[test]
    fn count_roll_without_a_preset_name_is_accepted() {
        let json = serde_json::json!({
            "type": "CountRoll", "counter": { "type": "Num", "value": 8 },
            "face": 10, "again": 10, "rules": []
        });
        assert!(serde_json::from_value::<ExprNode>(json).is_ok());
    }

    #[test]
    fn sub_expr_keeps_its_preset_name() {
        let restore = |json| {
            let node: ExprNode = serde_json::from_value(json).unwrap();
            serde_json::to_value(node).unwrap()
        };
        let inner = serde_json::json!({ "type": "Num", "value": 8.0 });
        let named = restore(serde_json::json!({
            "type": "SubExpr", "node": inner, "name": "伤害"
        }));
        assert_eq!(named["name"], "伤害");
        let plain = restore(serde_json::json!({ "type": "SubExpr", "node": inner }));
        assert!(plain["name"].is_null());
    }

    #[test]
    fn variable_snapshot_survives_expression_serialization() {
        let json = serde_json::json!({
            "type": "Binary",
            "op": "+",
            "l": { "type": "Roll", "counter": 1, "face": 20 },
            "r": { "type": "Variable", "name": "力量", "value": -2.5 }
        });
        let node: ExprNode = serde_json::from_value(json).unwrap();
        let restored = serde_json::to_value(node).unwrap();
        assert_eq!(
            restored["r"],
            serde_json::json!({
                "type": "Variable", "name": "力量", "value": -2.5
            })
        );
    }
}
