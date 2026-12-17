import React, { Component } from "react";
import { PropTypes } from "prop-types";
import axios from "axios";
import ContainerDimensions from "react-container-dimensions";
import * as d3 from "d3";
import { withTranslation } from "react-i18next";
import { Alert, Spin, Typography } from "antd";
import { findMeasure, getPlotUrl, paddedExtent } from "./helpers";

const { Text, Title } = Typography;

const MIN_WIDTH = 560;
const LEFT = 60;
const RIGHT_MARGIN = 10;
const CASE_COLOR = "#d4380d";
const CASE_TEXT = "#ad2102";
const OWN_COLOR = "#003eb3";

const labelAnchor = (x, right) =>
  x > right - 80 ? "end" : x < LEFT + 80 ? "start" : "middle";

// Places the median's label on the side away from the case when they are close.
const medianLabel = (medianX, caseX, right) => {
  if (Math.abs(medianX - caseX) > 100) {
    return { x: medianX, textAnchor: labelAnchor(medianX, right) };
  }
  return medianX >= caseX
    ? { x: medianX + 4, textAnchor: "start" }
    : { x: medianX - 4, textAnchor: "end" };
};

/**
 * One RNA or protein measurement: this case among its own tumor type, and the
 * same measurement across tumor types. The distribution is fetched on demand.
 */
class ExpressionPlots extends Component {
  state = { loading: true, error: null, plot: null };

  cancelSource = null;

  componentDidMount() {
    this.fetchPlot();
  }

  componentDidUpdate(prevProps) {
    const { dataset, row } = this.props;
    if (
      prevProps.row.key !== row.key ||
      prevProps.dataset?.id !== dataset?.id
    ) {
      this.fetchPlot();
    }
  }

  componentWillUnmount() {
    this.cancelSource?.cancel();
  }

  fetchPlot() {
    const { dataset, row } = this.props;
    this.cancelSource?.cancel();
    this.cancelSource = axios.CancelToken.source();
    this.setState({ loading: true, error: null, plot: null });
    axios
      .get(getPlotUrl(dataset, row.key), {
        cancelToken: this.cancelSource.token,
      })
      .then((response) => this.setState({ loading: false, plot: response.data }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        this.setState({ loading: false, error });
      });
  }

  getAxisLabel() {
    const { t, row } = this.props;
    return t(`components.expression-panel.axis-${row.type.toLowerCase()}`, {
      name: row.name,
    });
  }

  renderWithin(group, width) {
    const right = width - RIGHT_MARGIN;
    const { t, row, caseId, tumorType } = this.props;
    const x = d3
      .scaleLinear()
      .domain(paddedExtent([...group.values, row.value]))
      .range([LEFT, right]);
    const caseX = x(row.value);
    const medianX = x(group.quantiles[2]);
    const axisLabel = this.getAxisLabel();
    return (
      <svg
        width={width}
        height={158}
        role="img"
        aria-label={`${axisLabel}, ${tumorType}, ${caseId}`}
        style={{ display: "block" }}
      >
        {group.values.map((value, i) => (
          <circle
            key={i}
            cx={x(value)}
            cy={74 + (((i * 0.618) % 1) - 0.5) * 60}
            r={3}
            fill="#8c8c8c"
            fillOpacity={0.4}
          />
        ))}
        <line x1={medianX} x2={medianX} y1={36} y2={110} stroke="#1f1f1f" strokeWidth={2} />
        <text {...medianLabel(medianX, caseX, right)} y={30} fontSize={13} fill="#1f1f1f">
          {t("components.expression-panel.median-label", { tumorType })}
        </text>
        <line x1={caseX} x2={caseX} y1={18} y2={110} stroke={CASE_COLOR} strokeWidth={3} />
        <text x={caseX} y={12} textAnchor={labelAnchor(caseX, right)} fontSize={13} fill={CASE_TEXT}>
          {caseId}
        </text>
        <line x1={LEFT} x2={right} y1={112} y2={112} stroke="#bfbfbf" />
        {x.ticks(7).map((tick) => (
          <text key={tick} x={x(tick)} y={129} textAnchor="middle" fontSize={12} fill="#595959">
            {tick}
          </text>
        ))}
        <text x={(LEFT + right) / 2} y={151} textAnchor="middle" fontSize={13} fill="#1f1f1f">
          {axisLabel}
        </text>
      </svg>
    );
  }

  renderAcross(groups, width) {
    const right = width - RIGHT_MARGIN;
    const { t, row, caseId, tumorType } = this.props;
    const sorted = [...groups].sort((a, b) => b.quantiles[2] - a.quantiles[2]);
    const x = d3
      .scaleBand()
      .domain(sorted.map((d) => d.tumor_type))
      .range([LEFT, right])
      .padding(0.38);
    const y = d3
      .scaleLinear()
      .domain(paddedExtent([...sorted.flatMap((d) => d.quantiles), row.value]))
      .range([280, 12]);
    const caseY = y(row.value);
    const axisLabel = this.getAxisLabel();
    const tumorTypeLabel = t("components.expression-panel.tumor-type");
    return (
      <svg
        width={width}
        height={362}
        role="img"
        aria-label={`${axisLabel}, ${tumorTypeLabel}, ${caseId}`}
        style={{ display: "block" }}
      >
        <text transform="translate(14 146) rotate(-90)" textAnchor="middle" fontSize={13} fill="#1f1f1f">
          {axisLabel}
        </text>
        {y.ticks(6).map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={right} y1={y(tick)} y2={y(tick)} stroke="#f0f0f0" />
            <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end" fontSize={12} fill="#595959">
              {tick}
            </text>
          </g>
        ))}
        {sorted.map(({ tumor_type: type, n, quantiles: [p5, q1, median, q3, p95] }) => {
          const own = type === tumorType;
          const stroke = own ? OWN_COLOR : "#8c8c8c";
          const left = x(type);
          const middle = left + x.bandwidth() / 2;
          return (
            <g key={type}>
              <title>{`${type} (${n}): ${median}`}</title>
              <line x1={middle} x2={middle} y1={y(p95)} y2={y(p5)} stroke={stroke} />
              <rect
                x={left}
                y={y(q3)}
                width={x.bandwidth()}
                height={Math.max(1, y(q1) - y(q3))}
                fill={own ? "#91caff" : "#f0f0f0"}
                stroke={stroke}
              />
              <line x1={left} x2={left + x.bandwidth()} y1={y(median)} y2={y(median)} stroke={stroke} strokeWidth={2} />
              <text
                transform={`translate(${middle + 4} 290) rotate(-90)`}
                textAnchor="end"
                fontSize={12}
                fontWeight={own ? 700 : 400}
                fill={own ? OWN_COLOR : "#434343"}
              >
                {type}
              </text>
            </g>
          );
        })}
        <line x1={LEFT} x2={right} y1={caseY} y2={caseY} stroke={CASE_COLOR} strokeWidth={2} strokeDasharray="6 4" />
        <text
          x={right - 2}
          y={caseY < 30 ? caseY + 18 : caseY - 8}
          textAnchor="end"
          fontSize={13}
          fill={CASE_TEXT}
          stroke="#ffffff"
          strokeWidth={4}
          paintOrder="stroke"
        >
          {caseId}
        </text>
        <text x={(LEFT + right) / 2} y={354} textAnchor="middle" fontSize={13} fill="#1f1f1f">
          {tumorTypeLabel}
        </text>
      </svg>
    );
  }

  render() {
    const { t, row, tumorType } = this.props;
    const { loading, error, plot } = this.state;
    const groups = findMeasure(plot, row)?.groups || [];
    const ownGroup = groups.find((d) => d.tumor_type === tumorType);
    return (
      <div>
        <Title level={4} style={{ marginTop: 0, marginBottom: 12 }}>
          {row.name}
        </Title>
        {loading && <Spin />}
        {error && (
          <Alert type="error" showIcon message={t("components.expression-panel.load-error")} />
        )}
        {groups.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <ContainerDimensions>
              {({ width: available }) => {
                const width = Math.max(available, MIN_WIDTH);
                return (
                  <>
                    {ownGroup && (
                      <div style={{ marginBottom: 20 }}>
                        <Text strong>
                          {t("components.expression-panel.within", { tumorType })}
                        </Text>
                        {this.renderWithin(ownGroup, width)}
                      </div>
                    )}
                    <Text strong>{t("components.expression-panel.across")}</Text>
                    {this.renderAcross(groups, width)}
                  </>
                );
              }}
            </ContainerDimensions>
          </div>
        )}
      </div>
    );
  }
}
ExpressionPlots.propTypes = {
  dataset: PropTypes.object.isRequired,
  caseId: PropTypes.string,
  tumorType: PropTypes.string,
  row: PropTypes.object.isRequired,
};
export default withTranslation("common")(ExpressionPlots);
