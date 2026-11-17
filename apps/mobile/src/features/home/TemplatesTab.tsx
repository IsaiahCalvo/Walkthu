import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

type TemplateRow = { id: string; name: string; categories: Array<{ id: string; name: string; color: string | null }> };

const cacheKey = (userId: string) => `walkthrough.templates.${userId}`;

async function loadTemplates(): Promise<TemplateRow[]> {
  const { data: templates, error } = await supabase
    .from("templates")
    .select("id,name")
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
    categories: (types ?? [])
      .filter((c) => c.template_id === t.id)
      .map((c) => ({ id: c.id, name: c.name, color: c.color })),
  }));
}

/** Templates and their Categories, as on the desktop's Templates page. Read here, edited on the web. */
export function TemplatesTab({ userId }: { userId: string }) {
  const { colors, type } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const next = await loadTemplates();
      setRows(next);
      setOffline(false);
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(next)).catch(() => {});
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void AsyncStorage.getItem(cacheKey(userId))
      .then((saved) => {
        if (saved) setRows((current) => current ?? (JSON.parse(saved) as TemplateRow[]));
      })
      .catch(() => {});
    void refresh();
  }, [userId]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
      <View style={styles.titleRow}>
        <Text style={type.screenTitle}>Templates</Text>
        <Text style={styles.count}>
          {rows ? `${rows.length} template${rows.length === 1 ? "" : "s"}` : ""}
        </Text>
      </View>
      <Text style={[type.meta, styles.lead]}>Edit Templates and Categories on the web. New nodes on this phone use them.</Text>
      {offline ? <Text style={[type.meta, styles.offline]}>Offline. Showing the last saved copy.</Text> : null}
      <ScrollView
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.inkMuted} />}
        contentContainerStyle={styles.wrap}
      >
        {rows && rows.length === 0 ? <Text style={styles.empty}>No Templates yet. Make one on the web.</Text> : null}
        {(rows ?? []).map((template) => (
          <View key={template.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={type.title} numberOfLines={1}>
                {template.name}
              </Text>
              <Text style={type.label}>{template.categories.length} categories</Text>
            </View>
            {template.categories.map((category) => (
              <View key={category.id} style={styles.category}>
                <View style={[styles.swatch, { borderColor: category.color ?? colors.inkMuted }]} />
                <Text style={type.body} numberOfLines={1}>
                  {category.name}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingHorizontal: 16 },
  count: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkSoft },
  lead: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 },
  offline: { paddingHorizontal: 16, paddingBottom: 10, color: colors.accent },
  wrap: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  card: { borderWidth: 1, borderColor: colors.rule, borderRadius: radius, backgroundColor: colors.paper },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ruleStrong,
  },
  category: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, backgroundColor: colors.paper },
  empty: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    padding: 18,
    fontFamily: fonts.regular,
    color: colors.inkMuted,
  },
}));
