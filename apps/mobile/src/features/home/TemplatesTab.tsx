import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { ChevronDown, ChevronRight, LayoutTemplate, PencilLine, Plus, Search } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { supabase } from "@/lib/supabase";
import { fonts, radius } from "@/theme";
import { Button, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { addCategory, createTemplate, editCategoryAppearance, renameTemplate } from "@/lib/templateEdits";
import { makeStyles, useTheme } from "@/appearance";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import type { Anchor } from "@/components/popover";
import { ICON_STROKE, LIST_PANEL, SHEET, countLabel } from "@/phoneLayout";

type Category = { id: string; name: string; color: string | null; glyph?: string | null; hasIcon?: boolean };
type TemplateRow = { id: string; name: string; ownerId?: string; categories: Category[] };
type Edit = { kind: "template" } | { kind: "rename"; template: TemplateRow }
  | { kind: "category"; templateId: string; templateName: string }
  | { kind: "appearance"; templateId: string; category: Category };
const ringColors = ["#2563eb", "#16a34a", "#dc2626", "#d97706", "#9333ea"];

const cacheKey = (userId: string) => `walkthrough.templates.${userId}`;

async function loadTemplates(): Promise<TemplateRow[]> {
  const { data: templates, error } = await supabase
    .from("templates")
    .select("id,name,owner_id")
    .is("deleted_at", null)
    .order("name");
  if (error) throw error;
  const ids = (templates ?? []).map((t) => t.id);
  const { data: types, error: typesError } = ids.length
    ? await supabase
        .from("node_types")
        .select("id,name,color,glyph,icon_storage_path,template_id,sort_order")
        .in("template_id", ids)
        .is("walkthrough_id", null)
        .is("deleted_at", null)
        .order("sort_order")
    : { data: [], error: null };
  if (typesError) throw typesError;
  return (templates ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    ownerId: t.owner_id as string | undefined,
    categories: (types ?? [])
      .filter((c) => c.template_id === t.id)
      .map((c) => ({ id: c.id, name: c.name, color: c.color, glyph: c.glyph, hasIcon: Boolean(c.icon_storage_path) })),
  }));
}

export function TemplatesTab({ userId, plan, avatar, onAvatar }: {
  userId: string;
  /** The account's plan (app_metadata.account_plan): Free allows one Template. */
  plan?: unknown;
  avatar: string;
  onAvatar: (anchor: Anchor | null) => void;
}) {
  const { colors, theme, type } = useTheme();
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  // Only a pull shows the spinner: a spinner switched on by the first load
  // pushes the list down and then snaps it back up when it stops.
  const [pulling, setPulling] = useState(false);
  const [offline, setOffline] = useState(false);
  const [naming, setNaming] = useState<Edit | null>(null);
  const [draftColor, setDraftColor] = useState("");
  const [draftGlyph, setDraftGlyph] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const saveInProgress = useRef(false);
  const lastRefresh = useRef(0);
  const nameRef = useFocusWhenOpen(naming !== null && naming.kind !== "appearance");
  const [draftName, setDraftName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The offline line glides in and out instead of shoving the list.
  const reduceMotion = useReduceMotion();
  useLayoutGlide(offline ? "offline" : "", reduceMotion);

  const openingWeb = useRef(false);
  async function openTemplates(templateId?: string) {
    if (openingWeb.current) return;
    openingWeb.current = true;
    try {
      const origin = mobileReleaseChannel() === "nightly" ? "https://walkthru-nightly.kalvoe.com" : mobileAppUrl();
      const url = new URL("/?section=templates", origin);
      if (templateId) url.searchParams.set("template", templateId);
      await Linking.openURL(url.href);
    } catch {
      Alert.alert("Couldn’t open templates", "Check your connection and try again.");
    } finally {
      openingWeb.current = false;
    }
  }

  async function refresh() {
    const attempt = ++lastRefresh.current;
    try {
      const next = await loadTemplates();
      if (attempt !== lastRefresh.current) return;
      setRows(next);
      setOffline(false);
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(next)).catch(() => {});
    } catch {
      if (attempt === lastRefresh.current) setOffline(true);
    } finally {
      if (attempt === lastRefresh.current) setPulling(false);
    }
  }

  function startNaming(next: Edit) {
    setDraftName(next.kind === "rename" ? next.template.name : "");
    if (next.kind === "appearance") {
      setDraftColor(next.category.color ?? "");
      setDraftGlyph(next.category.glyph ?? "");
    }
    setNameError(null);
    setNaming(next);
  }

  async function saveName() {
    if (!naming || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    setNameError(null);
    try {
      const result = naming.kind === "template" ? await createTemplate(userId, plan, draftName)
        : naming.kind === "category" ? await addCategory(userId, naming.templateId, draftName)
        : naming.kind === "rename" ? await renameTemplate(userId, naming.template.id, draftName)
        : await editCategoryAppearance(userId, naming.templateId, naming.category.id, draftColor,
          naming.category.hasIcon || naming.category.glyph === undefined ? undefined : draftGlyph);
      if (!result.ok) {
        setNameError(result.reason);
        return;
      }
      setOpen(naming.kind === "template" || naming.kind === "rename" ? result.id : naming.templateId);
      setSearch("");
      setNaming(null);
      await refresh();
    } catch {
      setNameError("Could not save your changes. Check your connection and try again.");
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    void AsyncStorage.getItem(cacheKey(userId))
      .then((saved) => {
        // Parse outside React's updater so a damaged cache rejects this
        // promise instead of throwing during render. Keep legacy rows
        // without glyph metadata readable.
        if (!saved) return;
        const cached: unknown = JSON.parse(saved);
        if (!Array.isArray(cached) || !cached.every(row =>
          typeof row?.id === "string" && typeof row.name === "string"
          && Array.isArray(row.categories) && row.categories.every((category: Category) =>
            typeof category?.id === "string" && typeof category.name === "string"
            && (category.color == null || typeof category.color === "string")
            && (category.glyph == null || typeof category.glyph === "string")
          ),
        )) return;
        setRows(current => current ?? cached);
      })
      .catch(() => {});
    void refresh();
  }, [userId]);

  // A Template shows when its name or one of its Categories matches.
  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows ?? [];
    return (rows ?? []).filter((template) =>
      template.name.toLowerCase().includes(query)
      || template.categories.some((category) => category.name.toLowerCase().includes(query)));
  }, [rows, search]);

  return (
    <View style={styles.screen}>
      <HomeHeader
        title="Templates"
        count={rows ? countLabel(shown.length, "template") : undefined}
        avatar={avatar}
        onAvatar={onAvatar}
      >
        <SearchField value={search} onChangeText={(text) => { setSearch(text); setCollapsed([]); }} placeholder="Search templates" />
        <Button
          size="compact"
          kind="primary"
          label="New"
          icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
          onPress={() => startNaming({ kind: "template" })}
        />
      </HomeHeader>
      <ListPanel>
        <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={pulling}
          onRefresh={() => { setPulling(true); void refresh(); }} tintColor={colors.inkMuted} />}>
          <Text style={styles.lead}>
            {offline
              ? rows ? "Offline. Showing the last saved copy. Pull to retry." : "Could not load templates. Pull to retry."
              : "Use these categories for new nodes. Upload custom icons on the web."}
          </Text>
          <Pressable accessibilityRole="link" onPress={() => void openTemplates()}
            style={({ pressed }) => [styles.category, pressed && styles.pressed]}>
            <Text style={styles.addText}>Manage template shares on the web</Text>
          </Pressable>
          {rows && rows.length === 0 ? (
            <EmptyState Icon={LayoutTemplate} title="No templates yet" text="Press New to make one, then add its Categories." />
          ) : rows && shown.length === 0 ? (
            <EmptyState Icon={Search} title={`No template matches “${search.trim()}”`} />
          ) : null}
          {shown.map((template) => {
            const searching = Boolean(search.trim());
            const expanded = searching ? !collapsed.includes(template.id) : open === template.id;
            const owned = template.ownerId === userId;
            const Chevron = expanded ? ChevronDown : ChevronRight;
            return (
              <View key={template.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${template.name}, ${countLabel(template.categories.length, "category", "categories")}`}
                  onPress={() => searching
                    ? setCollapsed((ids) => expanded ? [...ids, template.id] : ids.filter((id) => id !== template.id))
                    : setOpen(expanded ? null : template.id)}
                  style={({ pressed }) => [styles.templateRow, pressed && styles.pressed]}
                >
                  <View style={styles.templateText}>
                    <Text style={styles.templateName} numberOfLines={1}>
                      {template.name}
                    </Text>
                    <Text style={styles.meta}>{countLabel(template.categories.length, "category", "categories")}</Text>
                  </View>
                  <Chevron size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                </Pressable>
                {expanded ? template.categories.map((category) => (
                  <Pressable key={category.id} disabled={!owned} accessibilityRole={owned ? "button" : "text"}
                    accessibilityLabel={owned ? `Edit appearance of ${category.name}` : category.name}
                    onPress={() => startNaming({ kind: "appearance", templateId: template.id, category })}
                    style={({ pressed }) => [styles.category, pressed && styles.pressed]}>
                    <View style={[styles.swatch, { borderColor: category.color ?? colors.inkMuted }]} />
                    <Text style={styles.categoryName} numberOfLines={1}>
                      {category.hasIcon ? "" : category.glyph ? category.glyph + " · " : ""}{category.name}
                    </Text>
                    {owned && <PencilLine size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />}
                  </Pressable>
                )) : null}
                {expanded && owned && (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${template.name}`}
                    onPress={() => startNaming({ kind: "rename", template })}
                    style={({ pressed }) => [styles.category, pressed && styles.pressed]}>
                    <PencilLine size={14} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
                    <Text style={styles.addText}>Rename template</Text>
                  </Pressable>
                )}
                {expanded && owned ? (
                  <Pressable accessibilityRole="link" accessibilityLabel={`Manage ${template.name} on the web`}
                    onPress={() => void openTemplates(template.id)}
                    style={({ pressed }) => [styles.category, pressed && styles.pressed]}>
                    <View style={styles.templateText}>
                      <Text style={styles.addText}>Manage on the web</Text>
                      <Text style={styles.meta}>Rename, reorder, move or copy categories and upload icons.</Text>
                    </View>
                    <ChevronRight size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                  </Pressable>
                ) : null}
                {expanded && owned ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Add a category to ${template.name}`}
                    onPress={() => startNaming({ kind: "category", templateId: template.id, templateName: template.name })}
                    style={({ pressed }) => [styles.category, pressed && styles.pressed]}
                  >
                    <Plus size={14} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
                    <Text style={styles.addText}>Add category</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      </ListPanel>

      <SheetModal
        visible={naming !== null}
        title={naming?.kind === "category" ? `New category in ${naming.templateName}`
          : naming?.kind === "rename" ? "Rename template" : naming?.kind === "appearance" ? naming.category.name : "New template"}
        hideDone
        onClose={() => { if (!saving) setNaming(null); }}
        footer={<View style={styles.sheetActions}>
          <Button label="Cancel" kind="quiet" disabled={saving} onPress={() => setNaming(null)} />
          <Button label={naming?.kind === "category" ? "Add" : naming?.kind === "template" ? "Create" : "Save"} kind="primary" disabled={saving}
            onPress={() => void saveName()} />
        </View>}
      >
        {naming?.kind === "appearance" ? (
          <>
            <Text style={type.meta}>Ring color</Text>
            <View style={styles.palette}>
              {ringColors.map((color) => (
                <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Use ${color}`}
                  accessibilityState={{ selected: draftColor.toLowerCase() === color }} disabled={saving}
                  onPress={() => { setDraftColor(color); setNameError(null); }}
                  style={[styles.chip, { borderColor: draftColor.toLowerCase() === color ? colors.ink : "transparent" }]}>
                  <View style={[styles.color, { backgroundColor: color }]} />
                </Pressable>
              ))}
              <Button label="Clear" kind="quiet" disabled={saving} onPress={() => { setDraftColor(""); setNameError(null); }} />
            </View>
            <TextInput style={styles.nameInput} accessibilityLabel="Ring color" placeholder="No ring"
              placeholderTextColor={colors.inkMuted} autoCorrect={false} autoCapitalize="none" keyboardAppearance={theme}
              value={draftColor} editable={!saving} onChangeText={(value) => { setDraftColor(value); setNameError(null); }} />
            {naming.category.hasIcon || naming.category.glyph === undefined ? null : (
              <>
                <Text style={type.meta}>Symbol or initials</Text>
                <TextInput style={styles.nameInput} accessibilityLabel="Symbol or initials" placeholder="Up to two letters"
                  placeholderTextColor={colors.inkMuted} autoCorrect={false} keyboardAppearance={theme}
                  value={draftGlyph} editable={!saving} onChangeText={(value) => { setDraftGlyph(value); setNameError(null); }} />
              </>
            )}
          </>
        ) : <TextInput
          ref={nameRef}
          selectTextOnFocus={naming?.kind === "rename"}
          accessibilityLabel={naming?.kind === "category" ? "Category name" : "Template name"}
          placeholder={naming?.kind === "category" ? "Category name, such as Camera" : "Template name"}
          placeholderTextColor={colors.inkMuted}
          value={draftName}
          onChangeText={(text) => { setDraftName(text); setNameError(null); }}
          maxLength={80}
          editable={!saving}
          returnKeyType="done"
          onSubmitEditing={() => void saveName()}
          keyboardAppearance={theme}
          style={styles.nameInput}
        />}
        {nameError ? <Text accessibilityLiveRegion="polite" style={styles.nameError}>{nameError}</Text> : null}
        {naming?.kind === "template" ? <Text style={type.meta}>Add its Categories next.</Text> : null}
      </SheetModal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  lead: { paddingHorizontal: 10, paddingVertical: 10, fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  // Survey's template row: 64px, the name in bold and one meta line, hairlines between.
  templateRow: {
    minHeight: LIST_PANEL.rowMinHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  templateText: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.pressed },
  templateName: { flexShrink: 1, fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  meta: { marginTop: 4, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  category: {
    minHeight: SHEET.row,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 22,
    paddingRight: 10,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  palette: { flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" },
  chip: { width: 40, height: 40, borderWidth: 2, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  color: { width: 26, height: 26, borderRadius: 13 },
  categoryName: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  addText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.inkSoft },
  nameInput: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  nameError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  sheetActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, backgroundColor: colors.paper },
}));
