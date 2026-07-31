import {
  Alert,
  Badge,
  Button,
  Empty,
  Grid,
  Layout,
  List,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
  Typography
} from "antd";
import {
  CloudServerOutlined,
  DatabaseOutlined,
  ReloadOutlined,
  TableOutlined
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { CollectionWorkspace } from "./components/CollectionWorkspace";
import { errorText } from "./utils";

const { Header, Content, Sider } = Layout;

interface UrlSelection {
  database?: string;
  collection?: string;
}

function readSelection(): UrlSelection {
  const params = new URLSearchParams(window.location.search);
  return {
    database: params.get("database") || undefined,
    collection: params.get("collection") || undefined
  };
}

function useUrlSelection() {
  const [selection, setSelectionState] = useState<UrlSelection>(readSelection);
  useEffect(() => {
    const onPopState = () => setSelectionState(readSelection());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const update = useCallback(
    (next: UrlSelection, options?: { replace?: boolean }) => {
      const params = new URLSearchParams();
      if (next.database) {
        params.set("database", next.database);
      }
      if (next.collection) {
        params.set("collection", next.collection);
      }
      const query = params.toString();
      const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
      if (options?.replace) {
        window.history.replaceState({}, "", url);
      } else {
        window.history.pushState({}, "", url);
      }
      setSelectionState(next);
    },
    []
  );
  return [selection, update] as const;
}

function StatusBadge({
  ok,
  label,
  detail
}: {
  ok?: boolean;
  label: string;
  detail?: string;
}) {
  return (
    <Tooltip title={detail}>
      <Tag color={ok === undefined ? "default" : ok ? "success" : "error"}>
        <Badge
          status={ok === undefined ? "default" : ok ? "success" : "error"}
        />{" "}
        {label}
      </Tag>
    </Tooltip>
  );
}

export default function App() {
  const screens = Grid.useBreakpoint();
  const compactNavigation = !screens.lg;
  const [selection, setSelection] = useUrlSelection();
  const selectedDatabase = selection.database;
  const selectedCollection = selection.collection;

  const status = useQuery({
    queryKey: ["status"],
    queryFn: api.status,
    refetchInterval: 15_000,
    retry: 1
  });
  const databases = useQuery({
    queryKey: ["databases"],
    queryFn: api.databases,
    retry: 1
  });
  const collections = useQuery({
    queryKey: ["collections", selectedDatabase],
    queryFn: () => api.collections(selectedDatabase!),
    enabled: Boolean(selectedDatabase),
    retry: 1
  });
  const detail = useQuery({
    queryKey: ["collection", selectedDatabase, selectedCollection],
    queryFn: () =>
      api.collectionDetail(selectedDatabase!, selectedCollection!),
    enabled: Boolean(selectedDatabase && selectedCollection),
    retry: 1
  });

  useEffect(() => {
    if (!databases.data?.length) {
      return;
    }
    if (
      !selectedDatabase ||
      !databases.data.some((database) => database.name === selectedDatabase)
    ) {
      const preferred =
        databases.data.find((database) => database.name === "default") ??
        databases.data[0];
      setSelection({ database: preferred!.name }, { replace: true });
    }
  }, [databases.data, selectedDatabase, setSelection]);

  useEffect(() => {
    if (!selectedDatabase || !collections.data) {
      return;
    }
    if (collections.data.length === 0) {
      if (selectedCollection) {
        setSelection({ database: selectedDatabase }, { replace: true });
      }
      return;
    }
    if (
      !selectedCollection ||
      !collections.data.some(
        (collection) => collection.name === selectedCollection
      )
    ) {
      setSelection(
        {
          database: selectedDatabase,
          collection: collections.data[0]!.name
        },
        { replace: true }
      );
    }
  }, [
    collections.data,
    selectedCollection,
    selectedDatabase,
    setSelection
  ]);

  const selectDatabase = (database: string) =>
    setSelection({ database });
  const selectCollection = (collection: string) =>
    setSelection({
      database: selectedDatabase!,
      collection
    });
  const refreshAll = async () => {
    await Promise.all([
      status.refetch(),
      databases.refetch(),
      selectedDatabase ? collections.refetch() : Promise.resolve(),
      selectedCollection ? detail.refetch() : Promise.resolve()
    ]);
  };

  return (
    <Layout className="app-shell">
      <Header className="app-header">
        <Space size={12}>
          <div className="brand-mark">
            <CloudServerOutlined />
          </div>
          <div className="brand-copy">
            <Typography.Title level={4}>Milvus Adminer</Typography.Title>
            <Typography.Text>数据库浏览与查询控制台</Typography.Text>
          </div>
        </Space>
        <Space wrap className="header-actions">
          <StatusBadge
            ok={status.data?.milvus.ok}
            label={`Milvus${status.data?.milvus.version ? ` ${status.data.milvus.version}` : ""}`}
            detail={status.data?.milvus.message}
          />
          <StatusBadge
            ok={status.data?.embedding.ok}
            label="Embedding"
            detail={
              status.data
                ? `${status.data.embedding.message} · ${status.data.embedding.model ?? ""}`
                : undefined
            }
          />
          <StatusBadge
            ok={status.data?.rerank.ok}
            label="Rerank"
            detail={
              status.data
                ? `${status.data.rerank.message} · ${status.data.rerank.model ?? ""}`
                : undefined
            }
          />
          <Button
            icon={<ReloadOutlined />}
            loading={
              status.isFetching ||
              databases.isFetching ||
              collections.isFetching ||
              detail.isFetching
            }
            onClick={() => void refreshAll()}
          >
            刷新
          </Button>
        </Space>
      </Header>

      <Layout
        className={`main-layout ${
          compactNavigation ? "compact-layout" : ""
        }`}
      >
        {compactNavigation ? (
          <div className="compact-navigation">
            <label className="compact-nav-field">
              <span>
                <DatabaseOutlined /> 数据库
              </span>
              <Select
                value={selectedDatabase}
                loading={databases.isLoading}
                status={databases.error ? "error" : undefined}
                placeholder={databases.error ? "数据库读取失败" : "选择数据库"}
                onChange={selectDatabase}
                options={databases.data?.map((database) => ({
                  value: database.name,
                  label: database.name
                }))}
              />
            </label>
            <label className="compact-nav-field">
              <span>
                <TableOutlined /> 集合
                {collections.data ? ` · ${collections.data.length}` : ""}
              </span>
              <Select
                value={selectedCollection}
                loading={collections.isLoading}
                status={collections.error ? "error" : undefined}
                disabled={!selectedDatabase}
                placeholder={
                  collections.error
                    ? "集合读取失败"
                    : collections.data?.length === 0
                      ? "该数据库没有集合"
                      : "选择集合"
                }
                onChange={selectCollection}
                options={collections.data?.map((collection) => ({
                  value: collection.name,
                  label: collection.name
                }))}
              />
            </label>
          </div>
        ) : (
          <>
            <Sider
              width={screens.xxl ? 230 : 190}
              theme="light"
              className="navigation-sider"
            >
              <div className="sider-title">
                <DatabaseOutlined /> 数据库
              </div>
              {databases.isLoading ? (
                <Skeleton active paragraph={{ rows: 5 }} />
              ) : databases.error ? (
                <Alert
                  type="error"
                  showIcon
                  message="读取失败"
                  description={errorText(databases.error)}
                />
              ) : (
                <List
                  split={false}
                  locale={{ emptyText: <Empty description="没有数据库" /> }}
                  dataSource={databases.data}
                  renderItem={(database) => (
                    <List.Item
                      className={`navigation-item ${
                        selectedDatabase === database.name ? "selected" : ""
                      }`}
                      onClick={() => selectDatabase(database.name)}
                    >
                      <Typography.Text ellipsis>
                        {database.name}
                      </Typography.Text>
                    </List.Item>
                  )}
                />
              )}
            </Sider>

            <Sider
              width={screens.xxl ? 260 : 210}
              theme="light"
              className="navigation-sider collections"
            >
              <div className="sider-title">
                <TableOutlined /> 集合
                {collections.data && (
                  <Typography.Text type="secondary">
                    {collections.data.length}
                  </Typography.Text>
                )}
              </div>
              {!selectedDatabase ? (
                <Empty description="请先选择数据库" />
              ) : collections.isLoading ? (
                <Skeleton active paragraph={{ rows: 6 }} />
              ) : collections.error ? (
                <Alert
                  type="error"
                  showIcon
                  message="读取失败"
                  description={errorText(collections.error)}
                />
              ) : (
                <List
                  split={false}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="该数据库没有集合"
                      />
                    )
                  }}
                  dataSource={collections.data}
                  renderItem={(collection) => (
                    <List.Item
                      className={`navigation-item ${
                        selectedCollection === collection.name ? "selected" : ""
                      }`}
                      onClick={() => selectCollection(collection.name)}
                    >
                      <Typography.Text ellipsis>
                        {collection.name}
                      </Typography.Text>
                      {collection.loadedPercentage !== undefined && (
                        <Badge
                          status={
                            collection.loadedPercentage === 100
                              ? "success"
                              : "processing"
                          }
                        />
                      )}
                    </List.Item>
                  )}
                />
              )}
            </Sider>
          </>
        )}

        <Content className="app-content">
          <CollectionWorkspace
            detail={detail.data}
            loading={detail.isLoading}
            error={detail.error}
          />
        </Content>
      </Layout>
    </Layout>
  );
}
