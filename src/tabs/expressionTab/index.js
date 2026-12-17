import React, { Component } from "react";
import { withTranslation } from "react-i18next";
import { connect } from "react-redux";
import { Alert, Skeleton } from "antd";
import ExpressionPanel from "../../components/expressionPanel";

class ExpressionTab extends Component {
  render() {
    const { t, loading, error, missing, caseId, dataset, rows, tumorType } = this.props;
    if (missing) return null;
    return (
      <Skeleton active loading={loading}>
        {error ? (
          <Alert type="error" showIcon message={t("components.expression-panel.load-error")} />
        ) : (
          <ExpressionPanel key={caseId} {...{ caseId, dataset, rows, tumorType }} />
        )}
      </Skeleton>
    );
  }
}
const mapStateToProps = (state) => ({
  caseId: state.CaseReport.id,
  dataset: state.Settings.dataset,
  loading: state.Expression.loading,
  error: state.Expression.error,
  missing: state.Expression.missing,
  rows: state.Expression.rows,
  tumorType: state.Expression.tumorType,
});
export default connect(mapStateToProps)(withTranslation("common")(ExpressionTab));
