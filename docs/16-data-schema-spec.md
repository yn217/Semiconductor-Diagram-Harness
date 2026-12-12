# IR詳細設計（Schema実装前の契約）
全ファイルはschema_versionを持ち、IDは非空文字列、同一名前空間で一意。参照はID、表示名は別。未知値はnull＋理由。数値は有限、幅/個数は正整数、座標は有限実数。
Circuit: top_module_id, revision, modules[]。Module: id,name,ports[],instances[],nets[],groups[]。Instance: id,type,module_ref|null,parameters,source_refs。Port: id,direction(in/out/inout),kind(data/address/control/clock/reset/other),width_bits,clock_domain_id|null。
Net: id,source endpoint,sinks[]（endpoint={instance_id|null,port_id}、nullは親境界）、kind,payload_width_bits,physical_width_bits,clock_frequency_mhz,transfers_per_cycle,parallel_channels,efficiency,required_GBps,latency。双方向/複数driverは明示的特殊型。幅変換は資源として表現。
Group: id,parent_module_id,member_ids,label,reason,parent_group_id|null。
Layout: id,circuit_revision,view_kind,units(px/um/mm),node_rects,port_positions,routes,group_rects,locks,physical_mapping。Rect={x,y,w,h}、w/h>0。Routeはnet_id、直交segment、junction、endpoint参照。表示座標と物理座標は別Layout/変換で管理。
Overlay: id,base_layout_hash,operation,steps[],arrows[],callouts[]。Step: id,resource_refs,net_refs,predecessors,parallel_group,condition,iteration。Arrowはnet_refと方向、offset。Calloutはstep_ref,text,rect。
Estimate: value|null,unit,status(requirement/assumption/estimate/measured/unknown),source,assumptions,model_version,PVT|null。
Report: run_id,artifact_hash,rule_results[],metrics,score,status,unresolved[]。
SC-001 MUST: JSON Schemaで型/必須/enum/範囲を検査、semantic validatorで参照・幅・階層循環・方向・経路・hashを検査。
SC-002 MUST: 未知値を勝手に補完しない。Schema移行は版と変換ログを保持。既存Editorとの互換はAdapter試験後に確定。
受入: 正常fixtureと不正型、重複ID、参照欠落、階層循環、幅不整合、未知値、版不一致の負例。実JSON Schemaは未実装。

Module定義とelaborated occurrenceを分離し、occurrence修飾参照・parameter・generate・port bindingを保持する。詳細はdocs/21 DH-001〜003。
