"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { exportExcelClient } from "@/lib/merchant/export-excel-client";
import { MemberMobileList } from "@/components/members/MemberMobileList";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { useUiHint } from "@/lib/merchant/use-ui-hint";

type Member = {
  id: string;
  store_id: string;
  member_no: string;
  name: string | null;
  phone: string | null;
  level: string | null;
  balance: number;
  points_balance: number;
  registration_source: string | null;
  inviter_member_id: string | null;
  created_at: string;
  birthday: string | null;
  last_purchase_at: string | null;
};

export default function MembersPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { storeId } = useCurrentStore();
  const { hintFocus, hintClick } = useUiHint();
  const [rows, setRows] = useState<Member[]>([]);
  const [inviterNames, setInviterNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<null | "add" | "coupon" | "points" | "balance" | "invite" | "history" | "tags">(null);
  const [tags, setTags] = useState<{ id: string; name: string; color: string }[]>([]);
  const [tagFilterId, setTagFilterId] = useState("");
  const [memberTagMap, setMemberTagMap] = useState<Record<string, string[]>>({});
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [historyRows, setHistoryRows] = useState<
    {
      id: string;
      txn_type: string;
      points_delta: number;
      amount_delta: number;
      note: string | null;
      created_at: string;
      related_order_id: string | null;
      order_no?: string | null;
    }[]
  >([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [form, setForm] = useState({ member_no: "", name: "", phone: "", level: "普通", birthday: "" });
  const [couponTplId, setCouponTplId] = useState("");
  const [coupons, setCoupons] = useState<{ id: string; code: string; name: string | null }[]>([]);
  const [pointsDelta, setPointsDelta] = useState(0);
  const [balanceDelta, setBalanceDelta] = useState(0);
  const [inviteCode, setInviteCode] = useState("");
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const PAGE_SIZE = 100;

  const loadTags = useCallback(async () => {
    if (!storeId) return;
    const { data } = await supabase.from("member_tags").select("id,name,color").eq("store_id", storeId).order("name");
    setTags((data as { id: string; name: string; color: string }[]) ?? []);
  }, [storeId, supabase]);

  const loadMembers = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    let q = supabase
      .from("members")
      .select(
        "id,store_id,member_no,name,phone,level,balance,points_balance,registration_source,inviter_member_id,created_at,birthday,last_purchase_at"
      )
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE)
      .offset(page * PAGE_SIZE);
    let countQ = supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId);
    if (tagFilterId) {
      const { data: linkRows } = await supabase
        .from("member_tag_assignments")
        .select("member_id")
        .eq("tag_id", tagFilterId);
      const mids = (linkRows ?? []).map((r: { member_id: string }) => r.member_id);
      if (mids.length === 0) {
        setRows([]);
        setMemberTagMap({});
        setTotalCount(0);
        setLoading(false);
        return;
      }
      q = q.in("id", mids);
      countQ = countQ.in("id", mids);
    }
    const [{ data, error }, { count, error: countErr }] = await Promise.all([q, countQ]);
    setLoading(false);
    if (error || countErr) {
      toast(`加载失败：${error?.message ?? countErr?.message}`, "error");
      return;
    }
    const list = (data as Member[]) ?? [];
    setTotalCount(count ?? 0);
    setRows(list);
    const map: Record<string, string[]> = {};
    if (list.length) {
      const mids = list.map((m) => m.id);
      const { data: links } = await supabase.from("member_tag_assignments").select("member_id, tag_id").in("member_id", mids);
      const tids = [...new Set((links ?? []).map((r: { tag_id: string }) => r.tag_id))];
      const tagById: Record<string, string> = {};
      if (tids.length) {
        const { data: tagRows } = await supabase.from("member_tags").select("id,name").in("id", tids);
        (tagRows ?? []).forEach((t: { id: string; name: string }) => {
          tagById[t.id] = t.name;
        });
      }
      (links ?? []).forEach((r: { member_id: string; tag_id: string }) => {
        const nm = tagById[r.tag_id] ?? r.tag_id;
        map[r.member_id] = [...(map[r.member_id] ?? []), nm];
      });
    }
    setMemberTagMap(map);
    const invIds = [...new Set(list.map((m) => m.inviter_member_id).filter(Boolean))] as string[];
    if (invIds.length) {
      const { data: invs } = await supabase.from("members").select("id,name,member_no").in("id", invIds);
      const invMap: Record<string, string> = {};
      (invs as { id: string; name: string | null; member_no: string }[] | null)?.forEach((i) => {
        invMap[i.id] = i.name || i.member_no;
      });
      setInviterNames(invMap);
    } else setInviterNames({});
  }, [storeId, supabase, toast, tagFilterId, page]);

  const loadCoupons = useCallback(async () => {
    if (!storeId) return;
    const { data } = await supabase.from("coupons").select("id,code,name").eq("store_id", storeId).eq("active", true);
    setCoupons((data as { id: string; code: string; name: string | null }[]) ?? []);
  }, [storeId, supabase]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadTags();
    });
  }, [loadTags]);

  useEffect(() => {
    setPage(0);
  }, [storeId, tagFilterId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadMembers();
      void loadCoupons();
    });
  }, [loadMembers, loadCoupons]);

  function openAdd() {
    setEditMember(null);
    setForm({ member_no: "", name: "", phone: "", level: "普通", birthday: "" });
    setModal("add");
  }

  function openEdit(m: Member) {
    setEditMember(m);
    setForm({
      member_no: m.member_no,
      name: m.name ?? "",
      phone: m.phone ?? "",
      level: m.level ?? "普通",
      birthday: m.birthday ? m.birthday.slice(0, 10) : "",
    });
    setModal("add");
  }

  async function openMemberTags(m: Member) {
    setEditMember(m);
    const { data: links } = await supabase.from("member_tag_assignments").select("tag_id").eq("member_id", m.id);
    setSelectedTagIds((links ?? []).map((r: { tag_id: string }) => r.tag_id));
    setModal("tags");
  }

  async function saveMemberTagAssignments() {
    if (!editMember || !storeId) return;
    const { error: delErr } = await supabase.from("member_tag_assignments").delete().eq("member_id", editMember.id);
    if (delErr) {
      toast(`清除标签失败：${delErr.message}`, "error");
      return;
    }
    if (selectedTagIds.length) {
      const rows = selectedTagIds.map((tag_id) => ({ member_id: editMember.id, tag_id }));
      const { error: insErr } = await supabase.from("member_tag_assignments").insert(rows);
      if (insErr) {
        toast(`保存标签失败：${insErr.message}`, "error");
        return;
      }
    }
    toast("标签已保存", "success");
    setModal(null);
    void loadMembers();
  }

  async function createStoreTag() {
    if (!storeId || !newTagName.trim()) {
      toast("请输入标签名称", "error");
      return;
    }
    const { error } = await supabase.from("member_tags").insert({
      store_id: storeId,
      name: newTagName.trim(),
      color: "#6366f1",
    });
    if (error) toast(`创建失败：${error.message}`, "error");
    else {
      toast("标签已创建", "success");
      setNewTagName("");
      void loadTags();
    }
  }

  async function saveMember(e: FormEvent) {
    e.preventDefault();
    if (!storeId || !form.member_no.trim()) {
      toast("请填写会员编号", "error");
      return;
    }
    if (editMember) {
      const { error } = await supabase
        .from("members")
        .update({
          name: form.name.trim() || null,
          phone: form.phone.trim() || null,
          level: form.level,
          registration_source: "manual",
          birthday: form.birthday ? form.birthday : null,
        })
        .eq("id", editMember.id);
      if (error) toast(`保存失败：${error.message}`, "error");
      else {
        toast("已保存", "success");
        setModal(null);
        void loadMembers();
      }
    } else {
      const { error } = await supabase.from("members").insert({
        store_id: storeId,
        member_no: form.member_no.trim(),
        name: form.name.trim() || null,
        phone: form.phone.trim() || null,
        level: form.level,
        registration_source: "manual",
        birthday: form.birthday ? form.birthday : null,
      });
      if (error) toast(`新增失败：${error.message}`, "error");
      else {
        toast("新增成功", "success");
        setModal(null);
        void loadMembers();
      }
    }
  }

  async function issueCoupon() {
    if (!editMember || !couponTplId) {
      toast("请选择会员与优惠券模板", "error");
      return;
    }
    const { error } = await supabase.from("member_coupons").insert({
      store_id: storeId!,
      member_id: editMember.id,
      coupon_id: couponTplId,
      status: "active",
    });
    if (error) toast(`发放失败：${error.message}`, "error");
    else {
      await supabase.from("member_activity_logs").insert({
        store_id: storeId!,
        member_id: editMember.id,
        event_type: "coupon_issued",
        payload: { coupon_id: couponTplId },
      });
      toast("优惠券已发放", "success");
      setModal(null);
    }
  }

  async function applyPoints() {
    if (!editMember) return;
    const d = Math.trunc(pointsDelta);
    if (d === 0) {
      toast("积分变动不能为 0", "error");
      return;
    }
    const next = editMember.points_balance + d;
    if (next < 0) {
      toast("积分不足扣减", "error");
      return;
    }
    const { error: u } = await supabase.from("members").update({ points_balance: next }).eq("id", editMember.id);
    if (u) {
      toast(u.message, "error");
      return;
    }
    await supabase.from("member_transactions").insert({
      store_id: storeId!,
      member_id: editMember.id,
      txn_type: d > 0 ? "points_add" : "points_sub",
      points_delta: d,
      amount_delta: 0,
      note: "后台积分调整",
    });
    toast("积分已更新", "success");
    setModal(null);
    void loadMembers();
  }

  async function applyBalance() {
    if (!editMember) return;
    const d = Math.round(balanceDelta * 100) / 100;
    if (d === 0) {
      toast("金额变动不能为 0", "error");
      return;
    }
    const next = Number(editMember.balance) + d;
    if (next < 0) {
      toast("余额不足扣减", "error");
      return;
    }
    const { error: u } = await supabase.from("members").update({ balance: next }).eq("id", editMember.id);
    if (u) {
      toast(u.message, "error");
      return;
    }
    await supabase.from("member_transactions").insert({
      store_id: storeId!,
      member_id: editMember.id,
      txn_type: d > 0 ? "balance_add" : "balance_sub",
      points_delta: 0,
      amount_delta: d,
      note: d > 0 ? "储值充值" : "储值扣减",
    });
    toast("余额已更新", "success");
    setModal(null);
    void loadMembers();
  }

  async function loadMemberHistory(m: Member) {
    setHistoryLoading(true);
    const { data, error } = await supabase
      .from("member_transactions")
      .select("id,txn_type,points_delta,amount_delta,note,created_at,related_order_id")
      .eq("member_id", m.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      toast(`加载流水失败：${error.message}`, "error");
      setHistoryRows([]);
      setHistoryLoading(false);
      return;
    }
    const rows = (data ?? []) as {
      id: string;
      txn_type: string;
      points_delta: number;
      amount_delta: number;
      note: string | null;
      created_at: string;
      related_order_id: string | null;
    }[];
    const oids = [...new Set(rows.map((r) => r.related_order_id).filter(Boolean))] as string[];
    let orderMap: Record<string, string> = {};
    if (oids.length) {
      const { data: ords } = await supabase.from("sales_orders").select("id,order_no").in("id", oids);
      orderMap = Object.fromEntries(
        ((ords ?? []) as { id: string; order_no: string }[]).map((o) => [o.id, o.order_no])
      );
    }
    setHistoryRows(
      rows.map((r) => ({
        ...r,
        order_no: r.related_order_id ? orderMap[r.related_order_id] ?? null : null,
      }))
    );
    setHistoryLoading(false);
  }

  function txnTypeLabel(t: string) {
    const map: Record<string, string> = {
      points_add: "积分增加",
      points_sub: "积分扣减",
      balance_add: "储值/余额增加",
      balance_sub: "余额扣减",
      stored_value: "储值",
      coupon_issue: "优惠券",
      adjust: "调整",
      consume: "消费",
      refund: "退款",
    };
    return map[t] ?? t;
  }

  async function createInvite() {
    if (!storeId || !editMember || !inviteCode.trim()) {
      toast("请填写邀请码", "error");
      return;
    }
    const { error } = await supabase.from("store_invite_codes").insert({
      store_id: storeId,
      code: inviteCode.trim(),
      inviter_member_id: editMember.id,
    });
    if (error) toast(`创建失败：${error.message}`, "error");
    else {
      toast("邀请码已生成", "success");
      setModal(null);
    }
  }

  const regLabel = (s: string | null) => {
    if (s === "self") return "自助注册";
    if (s === "invite") return "邀请注册";
    return "门店录入";
  };

  return (
    <div className="merchant-page merchant-page--h5">
      <MerchantPageHeader
        title="会员管理"
        subtitle="会员档案、积分、储值与标签"
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border border-gray-300 px-2 py-1 disabled:opacity-50"
            >
              上一页
            </button>
            <span>
              {page + 1} / {Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}（{totalCount}）
            </span>
            <button
              type="button"
              disabled={loading || (page + 1) * PAGE_SIZE >= totalCount}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-gray-300 px-2 py-1 disabled:opacity-50"
            >
              下一页
            </button>
          </div>
          <select
            value={tagFilterId}
            onChange={(e) => setTagFilterId(e.target.value)}
            onFocus={hintFocus("members.tag-filter")}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            title="按标签筛选"
          >
            <option value="">全部标签</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            placeholder="新标签名"
            className="w-28 rounded-lg border border-gray-300 px-2 py-2 text-sm"
          />
          <button type="button" onClick={() => void createStoreTag()} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
            新建标签
          </button>
          <button type="button" onClick={hintClick("members.add", openAdd)} className="merchant-btn-primary">
            新增会员
          </button>
          <button
            type="button"
            onClick={() =>
              void exportExcelClient(`会员_${Date.now()}`, [
                {
                  name: "会员",
                  rows: rows.map((m) => ({
                    会员编号: m.member_no,
                    姓名: m.name,
                    手机: m.phone,
                    等级: m.level,
                    生日: m.birthday ?? "",
                    标签: (memberTagMap[m.id] ?? []).join("、"),
                    余额: m.balance,
                    积分: m.points_balance,
                    来源: regLabel(m.registration_source),
                    邀请人: m.inviter_member_id ? inviterNames[m.inviter_member_id] ?? m.inviter_member_id : "",
                    注册时间: m.created_at,
                  })),
                },
              ], (msg) => toast(msg, "info")).then(() => toast("已导出", "success"))
            }
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
          >
            导出 Excel
          </button>
          </div>
        }
      />

      <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 md:hidden">
        <button type="button" onClick={hintClick("members.add", openAdd)} className="merchant-btn-primary flex-1">
          新增会员
        </button>
        <button
          type="button"
          disabled={page <= 0 || loading}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          className="merchant-btn-outline px-3 py-2 text-sm disabled:opacity-40"
        >
          上一页
        </button>
        <span className="text-xs text-gray-500">
          {page + 1}/{Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
        </span>
        <button
          type="button"
          disabled={loading || (page + 1) * PAGE_SIZE >= totalCount}
          onClick={() => setPage((p) => p + 1)}
          className="merchant-btn-outline px-3 py-2 text-sm disabled:opacity-40"
        >
          下一页
        </button>
      </div>

      <MemberMobileList
        rows={rows}
        tagNames={memberTagMap}
        loading={loading}
        onEdit={(m) => openEdit(m)}
        onPoints={(m) => {
          setEditMember(m);
          setPointsDelta(0);
          setModal("points");
        }}
        onBalance={(m) => {
          setEditMember(m);
          setBalanceDelta(0);
          setModal("balance");
        }}
        onHistory={(m) => {
          setEditMember(m);
          setModal("history");
          void loadMemberHistory(m);
        }}
      />

      <div className="merchant-desktop-only overflow-x-auto rounded-xl border border-gray-200">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="p-2">编号</th>
              <th className="p-2">姓名</th>
              <th className="p-2">手机</th>
              <th className="p-2">等级</th>
              <th className="p-2">生日</th>
              <th className="p-2">标签</th>
              <th className="p-2">余额</th>
              <th className="p-2">积分</th>
              <th className="p-2">来源</th>
              <th className="p-2">邀请人</th>
              <th className="p-2">注册时间</th>
              <th className="p-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={12} className="p-4 text-center">
                  加载中…
                </td>
              </tr>
            ) : (
              rows.map((m) => (
                <tr key={m.id} className="border-b border-gray-100">
                  <td className="p-2 font-mono text-xs">{m.member_no}</td>
                  <td className="p-2">{m.name ?? "-"}</td>
                  <td className="p-2">{m.phone ?? "-"}</td>
                  <td className="p-2">{m.level ?? "-"}</td>
                  <td className="p-2 text-xs">{m.birthday ? m.birthday.slice(0, 10) : "-"}</td>
                  <td className="p-2 max-w-[140px]">
                    <div className="flex flex-wrap gap-0.5">
                      {(memberTagMap[m.id] ?? []).length === 0 ? (
                        <span className="text-gray-400">-</span>
                      ) : (
                        (memberTagMap[m.id] ?? []).map((nm) => (
                          <span key={nm} className="rounded bg-[#eef2ff] px-1 py-0.5 text-[10px] text-indigo-800">
                            {nm}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="p-2">¥{Number(m.balance).toFixed(2)}</td>
                  <td className="p-2">{m.points_balance}</td>
                  <td className="p-2">{regLabel(m.registration_source)}</td>
                  <td className="p-2 text-xs">
                    {m.inviter_member_id ? inviterNames[m.inviter_member_id] ?? "-" : "-"}
                  </td>
                  <td className="p-2 text-xs text-gray-500">{new Date(m.created_at).toLocaleString()}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={hintClick("members.row-edit", () => openEdit(m))}
                        className="rounded border px-2 py-0.5 text-xs"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void openMemberTags(m)}
                        className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-900"
                      >
                        标签
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditMember(m);
                          setCouponTplId(coupons[0]?.id ?? "");
                          setModal("coupon");
                        }}
                        className="rounded border border-indigo-100 bg-[#eef2ff] px-2 py-0.5 text-xs text-[#6366f1]"
                      >
                        发券
                      </button>
                      <button
                        type="button"
                        onClick={hintClick("members.row-points", () => {
                          setEditMember(m);
                          setPointsDelta(0);
                          setModal("points");
                        })}
                        className="rounded border px-2 py-0.5 text-xs"
                      >
                        积分
                      </button>
                      <button
                        type="button"
                        onClick={hintClick("members.row-balance", () => {
                          setEditMember(m);
                          setBalanceDelta(0);
                          setModal("balance");
                        })}
                        className="rounded border px-2 py-0.5 text-xs"
                      >
                        储值
                      </button>
                      <button
                        type="button"
                        onClick={hintClick("members.row-history", () => {
                          setEditMember(m);
                          setModal("history");
                          void loadMemberHistory(m);
                        })}
                        className="rounded border border-gray-800 px-2 py-0.5 text-xs text-gray-800"
                      >
                        流水
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditMember(m);
                          setInviteCode(`INV${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
                          setModal("invite");
                        }}
                        className="rounded border px-2 py-0.5 text-xs"
                      >
                        邀请码
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modal === "add" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={saveMember} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">{editMember ? "编辑会员" : "新增会员"}</h3>
            <input
              disabled={Boolean(editMember)}
              value={form.member_no}
              onChange={(e) => setForm((f) => ({ ...f, member_no: e.target.value }))}
              placeholder="会员编号/卡号"
              className="mt-3 w-full rounded-lg border px-3 py-2"
            />
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="姓名"
              className="mt-2 w-full rounded-lg border px-3 py-2"
            />
            <input
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="手机号"
              className="mt-2 w-full rounded-lg border px-3 py-2"
            />
            <input
              value={form.level}
              onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}
              placeholder="等级"
              className="mt-2 w-full rounded-lg border px-3 py-2"
            />
            <label className="mt-2 block text-xs text-gray-500">生日（用于工作台提醒）</label>
            <input
              type="date"
              value={form.birthday}
              onChange={(e) => setForm((f) => ({ ...f, birthday: e.target.value }))}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button type="submit" className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white">
                保存
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {modal === "tags" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">会员标签</h3>
            <p className="text-sm text-gray-600">{editMember.name ?? editMember.member_no}</p>
            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto rounded border border-gray-100 p-2">
              {tags.length === 0 ? (
                <p className="text-sm text-gray-500">暂无标签，请先在列表上方「新建标签」。</p>
              ) : (
                tags.map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedTagIds.includes(t.id)}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedTagIds((s) => [...s, t.id]);
                        else setSelectedTagIds((s) => s.filter((id) => id !== t.id));
                      }}
                    />
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} />
                    {t.name}
                  </label>
                ))
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void saveMemberTagAssignments()}
                className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "coupon" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">发放优惠券</h3>
            <p className="text-sm text-gray-600">{editMember.name ?? editMember.member_no}</p>
            <select
              value={couponTplId}
              onChange={(e) => setCouponTplId(e.target.value)}
              className="mt-3 w-full rounded-lg border px-3 py-2"
            >
              {coupons.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} {c.name ? `- ${c.name}` : ""}
                </option>
              ))}
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void issueCoupon()}
                className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white"
              >
                确认发放
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "points" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">积分奖励 / 扣减</h3>
            <p className="text-sm">当前积分：{editMember.points_balance}</p>
            <input
              type="number"
              value={pointsDelta}
              onChange={(e) => setPointsDelta(parseInt(e.target.value, 10) || 0)}
              className="mt-3 w-full rounded-lg border px-3 py-2"
              placeholder="正数增加，负数减少"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void applyPoints()}
                className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white"
              >
                确认
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "balance" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">储值 / 余额</h3>
            <p className="text-xs text-gray-500">正数为充值，负数为扣减；开单时「余额抵扣」也会记入流水。</p>
            <p className="text-sm">当前余额：¥{Number(editMember.balance).toFixed(2)}</p>
            <input
              type="number"
              step="0.01"
              value={balanceDelta}
              onChange={(e) => setBalanceDelta(parseFloat(e.target.value) || 0)}
              className="mt-3 w-full rounded-lg border px-3 py-2"
              placeholder="正数充值，负数扣减"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void applyBalance()}
                className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white"
              >
                确认
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "history" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">消费与资产流水</h3>
            <p className="text-sm text-gray-600">
              {editMember.name ?? editMember.member_no} · 余额 ¥{Number(editMember.balance).toFixed(2)} · 积分{" "}
              {editMember.points_balance}
            </p>
            {historyLoading ? (
              <p className="mt-4 text-sm text-gray-500">加载中…</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2 pr-2">时间</th>
                      <th className="py-2 pr-2">类型</th>
                      <th className="py-2 pr-2">积分变动</th>
                      <th className="py-2 pr-2">金额变动</th>
                      <th className="py-2 pr-2">关联单号</th>
                      <th className="py-2">备注</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-gray-500">
                          暂无记录
                        </td>
                      </tr>
                    ) : (
                      historyRows.map((r) => (
                        <tr key={r.id} className="border-b border-gray-100">
                          <td className="py-2 pr-2 whitespace-nowrap">{new Date(r.created_at).toLocaleString("zh-CN")}</td>
                          <td className="py-2 pr-2">{txnTypeLabel(r.txn_type)}</td>
                          <td className="py-2 pr-2">{r.points_delta}</td>
                          <td className="py-2 pr-2">¥{Number(r.amount_delta).toFixed(2)}</td>
                          <td className="py-2 pr-2 font-mono text-[11px]">{r.order_no ?? "-"}</td>
                          <td className="py-2 text-gray-600">{r.note ?? "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "invite" && editMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold">生成邀请码</h3>
            <p className="text-sm text-gray-600">邀请人：{editMember.name ?? editMember.member_no}</p>
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className="mt-3 w-full rounded-lg border px-3 py-2 font-mono text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border px-3 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                onClick={() => void createInvite()}
                className="rounded-lg bg-[#6366f1] px-3 py-2 text-sm text-white"
              >
                保存邀请码
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
