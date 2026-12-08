import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { ChevronDown, ChevronRight, LayoutTemplate, Plus, Search } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { fonts, radius } from "@/theme";
import { Button, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { addCategory, createTemplate } from "@/lib/templateEdits";
import { makeStyles, useTheme } from "@/appearance";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import { ICON_STROKE, LIST_PANEL, SHEET, countLabel } from "@/phoneLayout";

type TemplateRow = { id: string; name: string; ownerId?: string; categories: Array<{ id: string; name: string; color: string | null }> };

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
        .select("id,name,color,template_id,sort_order")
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
      .map((c) => ({ id: c.id, name: c.name, color: c.color })),
  }));
}

/**
 * Templates and their Categories, as on the desktop's Templates page. New
 * makes a Template and a Template you own takes new Categories here; colours,
 * icons and the rest are edited on the web.
 */
export function TemplatesTab({ userId, plan, avatar, onAvatar }: {
  userId: string;
  /** The account's plan (app_metadata.account_plan): Free allows one Template. */
  plan?: unknown;
  avatar: string;
  onAvatar: () => void;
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
  const [naming, setNaming] = useState<{ kind: "template" } | { kind: "category"; templateId: string; templateName: string } | null>(null);
  const nameRef = useFocusWhenOpen(naming !== null);
  const [draftName, setDraftName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The offline line glides in and out instead of shoving the list.
  const reduceMotion = useReduceMotion();
  useLayoutGlide(offline ? "offline" : "", reduceMotion);

  async function refresh() {
    try {
      const next = await loadTemplates();
      setRows(next);
      setOffline(false);
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(next)).catch(() => {});
    } catch {
      setOffline(true);
    } finally {
      setPulling(false);
    }
  }

  function startNaming(next: NonNullable<typeof naming>) {
    setDraftName("");
    setNameError(null);
    setNaming(next);
  }

  async function saveName() {
    if (!naming || saving) return;
    setSaving(true);
    setNameError(null);
    const result = naming.kind === "template"
      ? await createTemplate(userId, plan, draftName)
      : await addCategory(userId, naming.templateId, draftName);
    setSaving(false);
    if (!result.ok) {
      setNameError(result.reason);
      return;
    }
    if (naming.kind === "template") setOpen(result.id);
    setNaming(null);
    await refresh();
  }

  useEffect(() => {
    void AsyncStorage.getItem(cacheKey(userId))
      .then((saved) => {
        if (saved) setRows((current) => current ?? (JSON.parse(saved) as TemplateRow[]));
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
        count={rows ? countLabel(rows.length, "template") : undefined}
        avatar={avatar}
        onAvatar={onAvatar}
      >
        <SearchField value={search} onChangeText={setSearch} placeholder="Search templates" />
        <Button
          size="compact"
          kind="primary"
          label="New"
          icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
          onPress={() => startNaming({ kind: "template" })}
        />
      </HomeHeader>
      <ListPanel>
        <ScrollView refreshControl={<RefreshControl refreshing={pulling}
          onRefresh={() => { setPulling(true); void refresh(); }} tintColor={colors.inkMuted} />}>
          <Text style={styles.lead}>
            {offline ? "Offline. Showing the last saved copy. " : ""}New nodes on this device use these Categories. Edit colours and icons on the web.
          </Text>
          {rows && rows.length === 0 ? (
            <EmptyState Icon={LayoutTemplate} title="No templates yet" text="Press New to make one, then add its Categories." />
          ) : rows && shown.length === 0 ? (
            <EmptyState Icon={Search} title={`No template matches “${search.trim()}”`} />
          ) : null}
          {/* Survey's template row: the name and one meta line. A tap shows its
              Categories here, since Templates are edited on the web. */}
          {shown.map((template) => {
            const expanded = open === template.id || Boolean(search.trim());
            const Chevron = expanded ? ChevronDown : ChevronRight;
            return (
              <View key={template.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${template.name}, ${countLabel(template.categories.length, "category", "categories")}`}
                  onPress={() => setOpen(open === template.id ? null : template.id)}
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
                  <View key={category.id} style={styles.category}>
                    <View style={[styles.swatch, { borderColor: category.color ?? colors.inkMuted }]} />
                    <Text style={styles.categoryName} numberOfLines={1}>
                      {category.name}
                    </Text>
                  </View>
                )) : null}
                {expanded && template.ownerId === userId ? (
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
        title={naming?.kind === "category" ? `New category in ${naming.templateName}` : "New template"}
        hideDone
        onClose={() => { if (!saving) setNaming(null); }}
        footer={<View style={styles.sheetActions}>
          <Button label="Cancel" kind="quiet" disabled={saving} onPress={() => setNaming(null)} />
          <Button label={naming?.kind === "category" ? "Add" : "Create"} kind="primary" disabled={saving}
            onPress={() => void saveName()} />
        </View>}
      >
        <TextInput
          ref={nameRef}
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
        />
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
  categoryName: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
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
